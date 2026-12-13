//! SRPG Studio 数据文件识别、解码与取词
//!
//! 【无真实样本，按公开结构规范实现，未真机验证】
//! - MTool 逆向结论：工程为 `Game.exe` + `Data/`，数据文件是 `.db`（自定义二进制，
//!   不是 SQLite）或 `.srpgdata`；脚本文本在工程源码里是 `.txt` / `.json` 风格，运行时打包。
//! - 本模块只处理「可识别的文本 / 弱结构数据」：UTF-8 / UTF-16 / Shift-JIS 文本、
//!   JSON 字符串字面量，以及**连续出现的 4 字节长度前缀 + UTF-8/UTF-16LE 字符串段**。
//! - 不认识的文件/字节一律不处理；长度前缀段必须成串且可干净解码才认，
//!   绝不按猜出来的字节偏移改写 `.db` / `.srpgdata`。

use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};

/// 单个文本文件容量上限：超过则不做取词/改写，明确报边界。
pub const MAX_SCAN_FILE: u64 = 32 * 1024 * 1024;
/// 长度前缀段单条 payload 上限。
const MAX_PAYLOAD: usize = 16_000;
/// 目录递归深度上限。
const MAX_DEPTH: usize = 6;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DataKind {
    Json,
    Text,
    /// `.db` / `.srpgdata`：只做保守取词，不改写
    WeakBinary,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

#[derive(Debug, Clone)]
pub struct DecodedText {
    pub text: String,
    pub encoding: &'static str,
    pub had_bom: bool,
}

#[derive(Debug, Clone)]
pub struct Source {
    /// 展示用路径（游戏目录相对，正斜杠）
    pub label: String,
    /// 写出/回写用的游戏目录相对路径（正斜杠）
    pub rel: String,
    pub kind: DataKind,
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct TextItem {
    pub key: String,
    pub field: String,
    pub source: String,
}

#[derive(Debug, Clone)]
pub struct LpString {
    pub offset: usize,
    pub payload_len: usize,
    pub text: String,
}

/// 按扩展名分类；不认识的类型返回 `None`，插件不会碰它。
pub fn classify(path: &Path) -> Option<DataKind> {
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    match ext.as_str() {
        "json" => Some(DataKind::Json),
        "txt" | "csv" | "tsv" | "xml" | "ini" | "log" => Some(DataKind::Text),
        "db" | "srpgdata" => Some(DataKind::WeakBinary),
        _ => None,
    }
}

/// 归档/补丁路径净化：拒绝绝对路径、`..`、盘符、控制字符。
pub fn sanitize_rel(input: &str) -> Option<String> {
    if input.is_empty() || input.chars().any(|c| c.is_control()) {
        return None;
    }
    let s = input.replace('\\', "/");
    if s.starts_with('/') {
        return None;
    }
    let bytes = s.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return None;
    }
    for c in Path::new(&s).components() {
        match c {
            Component::Normal(_) => {}
            _ => return None,
        }
    }
    Some(s)
}

pub fn safe_join(base: &Path, rel: &str) -> Option<PathBuf> {
    let s = sanitize_rel(rel)?;
    let mut p = base.to_path_buf();
    for part in s.split('/') {
        if part.is_empty() {
            continue;
        }
        p.push(part);
    }
    Some(p)
}

fn relative_path(game_dir: &Path, p: &Path) -> Option<String> {
    let rel = p.strip_prefix(game_dir).ok()?;
    sanitize_rel(&rel.to_string_lossy().replace('\\', "/"))
}

/// 递归发现可识别的数据文件；顺便把无法处理的边界写进 `failed`。
pub fn discover(game_dir: &Path, failed: &mut Vec<String>) -> Vec<Source> {
    fn walk(dir: &Path, depth: usize, out: &mut Vec<PathBuf>) {
        if depth > MAX_DEPTH {
            return;
        }
        let rd = match fs::read_dir(dir) {
            Ok(r) => r,
            Err(_) => return,
        };
        for item in rd.flatten() {
            let p = item.path();
            if p.is_dir() {
                let name = p.file_name().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default();
                if matches!(name.as_str(), "plugin" | "savedata" | "savedir" | "target" | ".git" | "node_modules" | "dist") {
                    continue;
                }
                walk(&p, depth + 1, out);
            } else if p.is_file() {
                out.push(p);
            }
        }
    }

    let mut files = Vec::new();
    walk(game_dir, 0, &mut files);
    files.sort();

    let mut out = Vec::new();
    let mut seen = HashSet::new();
    for p in files {
        let Some(kind) = classify(&p) else { continue };
        let Some(rel) = relative_path(game_dir, &p) else {
            failed.push(format!("{}: 路径无法安全规范化，已跳过", p.display()));
            continue;
        };
        if !seen.insert(rel.clone()) {
            continue;
        }
        let len = fs::metadata(&p).map(|m| m.len()).unwrap_or(0);
        if len > MAX_SCAN_FILE {
            failed.push(format!("UNSUPPORTED_VARIANT: {rel} 超过 {} 字节，未处理", MAX_SCAN_FILE));
            continue;
        }
        match fs::read(&p) {
            Ok(bytes) => out.push(Source { label: rel.clone(), rel, kind, bytes }),
            Err(e) => failed.push(format!("{rel}: 读取失败 {e}")),
        }
    }
    out
}

/// BOM / UTF-8 / Shift-JIS 依次尝试；无法干净解码返回 `None`（当作未知二进制）。
pub fn decode_text(bytes: &[u8]) -> Option<DecodedText> {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (text, _, _) = encoding_rs::UTF_8.decode(&bytes[3..]);
        return Some(DecodedText { text: text.into_owned(), encoding: "utf-8", had_bom: true });
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let (text, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return Some(DecodedText { text: text.into_owned(), encoding: "utf-16le", had_bom: true });
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let (text, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return Some(DecodedText { text: text.into_owned(), encoding: "utf-16be", had_bom: true });
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return Some(DecodedText { text: s.to_string(), encoding: "utf-8", had_bom: false });
    }
    let (text, _, bad) = encoding_rs::SHIFT_JIS.decode(bytes);
    if bad {
        return None;
    }
    Some(DecodedText { text: text.into_owned(), encoding: "shift_jis", had_bom: false })
}

/// 保守判定「这行是不是玩家可见文本」。宁可漏，不可脏。
pub fn clean_segment(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.is_empty() || s.len() > crate::trs::MAX_LEN {
        return None;
    }
    // 变量引用 / 注释 / URL / 以 `{` 开头的模板不是正文
    if s.starts_with('&') || s.starts_with('#') || s.starts_with("//") || s.starts_with('{') || s.contains("://") {
        return None;
    }
    if s.chars().any(|c| {
        let u = c as u32;
        u < 0x20 && !matches!(c, '\t' | '\n' | '\r')
    }) {
        return None;
    }
    if !s.chars().any(|c| c.is_alphanumeric()) {
        return None;
    }
    if crate::trs::garbled_ratio(s) > 0.25 {
        return None;
    }
    // 纯标识符 / 路径 / 赋值表达式不是正文
    if s.chars().all(|c| {
        c.is_ascii_alphanumeric()
            || matches!(c, '_' | '/' | '\\' | '.' | ':' | '-' | '=' | ' ')
    }) {
        return None;
    }
    Some(s.to_string())
}

fn is_ascii_ws(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\r' | b'\n' | 0x0b | 0x0c)
}

/// 每一行的「去空白后正文」字节区间（按 ASCII 空白裁剪，UTF-8 边界安全）。
pub fn line_spans(text: &str) -> Vec<Span> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut start = 0usize;
    for i in 0..=b.len() {
        if i == b.len() || b[i] == b'\n' {
            let mut s = start;
            let mut e = i;
            while s < e && is_ascii_ws(b[s]) {
                s += 1;
            }
            while e > s && is_ascii_ws(b[e - 1]) {
                e -= 1;
            }
            if e > s {
                out.push(Span { start: s, end: e });
            }
            start = i + 1;
        }
    }
    out
}

/// JSON 里「值字符串」的内部字节区间（不含引号）；键名字符串跳过。
pub fn json_string_spans(text: &str) -> Vec<Span> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        if b[i] != b'"' {
            i += 1;
            continue;
        }
        let start = i + 1;
        i += 1;
        let mut end = None;
        while i < b.len() {
            if b[i] == b'\\' {
                i += 2;
                continue;
            }
            if b[i] == b'"' {
                end = Some(i);
                break;
            }
            i += 1;
        }
        let Some(e) = end else { break };
        let mut j = e + 1;
        while j < b.len() && b[j].is_ascii_whitespace() {
            j += 1;
        }
        if !(j < b.len() && b[j] == b':') {
            out.push(Span { start, end: e });
        }
        i = e + 1;
    }
    out
}

/// 借 serde_json 正确处理 `\uXXXX` 与代理对；内含水非法控制符时返回 `None`。
pub fn json_unescape(inner: &str) -> Option<String> {
    let quoted = format!("\"{inner}\"");
    serde_json::from_str::<String>(&quoted).ok()
}

/// 返回 JSON 字符串字面量的「内部」文本（不含两端引号）。
pub fn json_escape_inner(s: &str) -> String {
    let q = serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string());
    q[1..q.len().saturating_sub(1)].to_string()
}

/// 从一个已解码文件里取词。长度前缀段的取词走 `scan_lp_strings`。
pub fn extract_items(text: &str, source: &str, kind: DataKind) -> Vec<TextItem> {
    let mut out = Vec::new();
    match kind {
        DataKind::Text => {
            for sp in line_spans(text) {
                if let Some(key) = clean_segment(&text[sp.start..sp.end]) {
                    out.push(TextItem { key, field: "text".to_string(), source: source.to_string() });
                }
            }
        }
        DataKind::Json => {
            for sp in json_string_spans(text) {
                if let Some(v) = json_unescape(&text[sp.start..sp.end]) {
                    if let Some(key) = clean_segment(&v) {
                        out.push(TextItem { key, field: "json".to_string(), source: source.to_string() });
                    }
                }
            }
        }
        DataKind::WeakBinary => {}
    }
    out
}

/// 精确 key 命中才替换整段原文：文本替换行内容，JSON 替换字符串字面量内部。
/// 这样不会因为一条译文碰巧是另一条的子串而误伤。
pub fn apply_to_text(text: &str, table: &std::collections::BTreeMap<String, String>, kind: DataKind) -> (String, usize) {
    if table.is_empty() {
        return (text.to_string(), 0);
    }
    let pairs: Vec<(Span, String)> = match kind {
        DataKind::Text => line_spans(text)
            .into_iter()
            .filter_map(|sp| clean_segment(&text[sp.start..sp.end]).map(|k| (sp, k)))
            .collect(),
        DataKind::Json => json_string_spans(text)
            .into_iter()
            .filter_map(|sp| json_unescape(&text[sp.start..sp.end]).and_then(|v| clean_segment(&v)).map(|k| (sp, k)))
            .collect(),
        DataKind::WeakBinary => Vec::new(),
    };

    let mut reps: Vec<(usize, usize, String)> = Vec::new();
    for (sp, key) in pairs {
        if let Some(value) = table.get(&key) {
            let new = if kind == DataKind::Json { json_escape_inner(value) } else { value.clone() };
            reps.push((sp.start, sp.end, new));
        }
    }
    if reps.is_empty() {
        return (text.to_string(), 0);
    }
    let n = reps.len();
    reps.sort_by_key(|r| std::cmp::Reverse(r.0));
    let mut out = text.to_string();
    for (start, end, value) in reps {
        out.replace_range(start..end, &value);
    }
    (out, n)
}

#[derive(Debug, Clone, Copy)]
enum LpEnc {
    Utf8,
    Utf16LeBytes,
    Utf16LeChars,
}

fn utf16le_strict(payload: &[u8]) -> Option<String> {
    if payload.len() % 2 != 0 {
        return None;
    }
    let units: Vec<u16> = payload.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
    String::from_utf16(&units).ok()
}

fn lp_candidates(bytes: &[u8], enc: LpEnc) -> Vec<LpString> {
    let mut out = Vec::new();
    let mut off = 0usize;
    while off + 4 <= bytes.len() {
        let n0 = u32::from_le_bytes([bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]]) as usize;
        let n = match enc {
            LpEnc::Utf8 => n0,
            LpEnc::Utf16LeBytes => n0,
            LpEnc::Utf16LeChars => n0.saturating_mul(2),
        };
        if n == 0 || n > MAX_PAYLOAD {
            off += 1;
            continue;
        }
        let end = off + 4 + n;
        if end > bytes.len() {
            off += 1;
            continue;
        }
        let payload = &bytes[off + 4..end];
        let decoded = match enc {
            LpEnc::Utf8 => std::str::from_utf8(payload).ok().map(str::to_string),
            LpEnc::Utf16LeBytes | LpEnc::Utf16LeChars => utf16le_strict(payload),
        };
        if let Some(text) = decoded {
            if let Some(key) = clean_segment(&text) {
                out.push(LpString { offset: off, payload_len: n, text: key });
            }
        }
        off += 1;
    }
    out
}

fn consecutive_runs(cands: Vec<LpString>) -> Vec<Vec<LpString>> {
    let mut out = Vec::new();
    let mut cur: Vec<LpString> = Vec::new();
    for c in cands {
        if let Some(last) = cur.last() {
            if c.offset != last.offset + 4 + last.payload_len {
                if cur.len() >= 3 {
                    out.push(std::mem::take(&mut cur));
                } else {
                    cur.clear();
                }
            }
        }
        cur.push(c);
    }
    if cur.len() >= 3 {
        out.push(cur);
    }
    out
}

fn score(v: &[LpString]) -> (usize, usize) {
    (v.len(), v.iter().map(|s| s.text.chars().count()).sum())
}

/// 保守识别「连续 4 字节长度前缀 + 字符串」段。
///
/// 只有至少 3 条首尾相接、可严格解码、且都是玩家可见文本的段才被承认；
/// 随机二进制几乎不可能满足，找到了也不据此猜测其它字段的字节偏移。
pub fn scan_lp_strings(bytes: &[u8]) -> Vec<LpString> {
    let mut best: Vec<LpString> = Vec::new();
    for enc in [LpEnc::Utf8, LpEnc::Utf16LeBytes, LpEnc::Utf16LeChars] {
        for run in consecutive_runs(lp_candidates(bytes, enc)) {
            if score(&run).1 < 12 {
                continue;
            }
            if score(&run) > score(&best) {
                best = run;
            }
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_only_known_extensions() {
        assert_eq!(classify(Path::new("Data/a.txt")), Some(DataKind::Text));
        assert_eq!(classify(Path::new("Data/a.JSON")), Some(DataKind::Json));
        assert_eq!(classify(Path::new("Data/a.db")), Some(DataKind::WeakBinary));
        assert_eq!(classify(Path::new("Data/a.srpgdata")), Some(DataKind::WeakBinary));
        assert_eq!(classify(Path::new("Game.exe")), None);
        assert_eq!(classify(Path::new("Data/a.png")), None);
    }

    #[test]
    fn sanitize_rel_rejects_unsafe_paths() {
        assert_eq!(sanitize_rel("Data/a.txt").as_deref(), Some("Data/a.txt"));
        assert_eq!(sanitize_rel("Data\\a.txt").as_deref(), Some("Data/a.txt"));
        assert!(sanitize_rel("../Game.exe").is_none());
        assert!(sanitize_rel("/abs/path").is_none());
        assert!(sanitize_rel("C:/Windows/x").is_none());
        assert!(sanitize_rel("a\0b").is_none());
    }

    #[test]
    fn decode_text_handles_bom_utf8_utf16le_and_shiftjis() {
        let bom = decode_text(&[0xEF, 0xBB, 0xBF, 0x41, 0x42]).unwrap();
        assert_eq!((bom.text.as_str(), bom.encoding, bom.had_bom), ("AB", "utf-8", true));

        let mut u16le = vec![0xFF, 0xFE];
        for u in "あい".encode_utf16() {
            u16le.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_text(&u16le).unwrap().text, "あい");

        let sjis = [0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd];
        assert_eq!(decode_text(&sjis).unwrap().encoding, "shift_jis");
        assert_eq!(decode_text(&sjis).unwrap().text, "こんにちは");
    }

    #[test]
    fn clean_segment_filters_noise_but_keeps_player_text() {
        assert_eq!(clean_segment("  こんにちは  ").as_deref(), Some("こんにちは"));
        assert!(clean_segment("&f.text").is_none());
        assert!(clean_segment("  # comment").is_none());
        assert!(clean_segment("Data/a.txt").is_none());
        assert!(clean_segment("hp = 3").is_none());
        assert!(clean_segment("").is_none());
    }

    #[test]
    fn line_spans_trim_whitespace() {
        let sp = line_spans("  first  \n\n\tsecond\n");
        assert_eq!(sp.len(), 2);
        assert_eq!(&"  first  \n\n\tsecond\n"[sp[0].start..sp[0].end], "first");
        assert_eq!(&"  first  \n\n\tsecond\n"[sp[1].start..sp[1].end], "second");
    }

    #[test]
    fn json_spans_skip_keys_and_apply_escapes_correctly() {
        let src = r#"{"name":"挨拶","msg":"こんにちは\u3002"}"#;
        let items = extract_items(src, "a.json", DataKind::Json);
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, ["挨拶", "こんにちは。"]);
        assert!(items.iter().all(|i| i.field == "json"));

        let table: std::collections::BTreeMap<String, String> =
            [("こんにちは。".to_string(), "你好。".to_string())].into_iter().collect();
        let (out, n) = apply_to_text(src, &table, DataKind::Json);
        assert_eq!(n, 1);
        assert!(out.contains("\"msg\":\"你好。\""));
        assert!(out.contains("\"name\":\"挨拶\""), "键名不该被改");
        assert!(serde_json::from_str::<serde_json::Value>(&out).is_ok(), "结果必须仍是合法 JSON");
    }

    #[test]
    fn apply_to_text_replaces_only_cleaned_lines() {
        let src = " こんにちは \n&f.text\nData/a.txt\n二行目\n";
        let table: std::collections::BTreeMap<String, String> =
            [("こんにちは".to_string(), "你好".to_string())].into_iter().collect();
        let (out, n) = apply_to_text(src, &table, DataKind::Text);
        assert_eq!(n, 1);
        assert!(out.starts_with(" 你好 \n"));
        assert!(out.contains("&f.text\nData/a.txt\n二行目"));
    }

    fn lp_fixture() -> Vec<u8> {
        let mut b = Vec::new();
        for s in ["第一句话", "第二句话", "第三句话"] {
            let p = s.as_bytes();
            b.extend_from_slice(&(p.len() as u32).to_le_bytes());
            b.extend_from_slice(p);
        }
        b
    }

    #[test]
    fn scan_lp_strings_finds_consecutive_utf8_records() {
        let found = scan_lp_strings(&lp_fixture());
        assert_eq!(found.len(), 3);
        assert_eq!(found[0].text, "第一句话");
        assert_eq!(found[2].offset, 4 + 12 + 4 + 12);
    }

    #[test]
    fn scan_lp_strings_rejects_unrecognized_binary() {
        assert!(scan_lp_strings(&vec![0xFFu8; 512]).is_empty());
        assert!(scan_lp_strings(&[0x01, 0x02, 0x03]).is_empty());
    }

    #[test]
    fn discover_walks_data_and_skips_noise_dirs() {
        let tmp = std::env::temp_dir().join(format!("srpg-data-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("Data")).unwrap();
        fs::create_dir_all(tmp.join("savedata")).unwrap();
        fs::write(tmp.join("Data/a.db"), [0u8; 4]).unwrap();
        fs::write(tmp.join("Data/b.txt"), "こんにちは").unwrap();
        fs::write(tmp.join("savedata/c.txt"), "不该被收").unwrap();
        fs::write(tmp.join("Game.exe"), [0u8; 4]).unwrap();
        let mut failed = Vec::new();
        let src = discover(&tmp, &mut failed);
        let rels: Vec<&str> = src.iter().map(|s| s.rel.as_str()).collect();
        assert_eq!(rels, ["Data/a.db", "Data/b.txt"]);
        assert!(failed.is_empty());
        let _ = fs::remove_dir_all(&tmp);
    }
}
