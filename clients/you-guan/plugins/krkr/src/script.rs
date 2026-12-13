//! KAG（.ks）/ TJS（.tjs）脚本文本提取与回写
//!
//! 【按公开 KAG 语法实现，未在真实游戏样本验证取词完整度】
//! - 抓取 `[message]` … `[l]/[p]/[/message]` 之间的正文；`[r]` 作为分段边界
//! - 标签自身的属性（文件名、变量名、按钮 caption 等）不算正文
//! - `;...` 行注释、`/* ... */` 块注释跳过
//! - `\[` 转义、`\t` / `\n` 等控制符按原文保留，不做归一化
//! - .tjs 额外只收「含 CJK 的字符串字面量」，避免把变量名/路径当正文
//!
//! 【实测】本机样本 3 的松散 `xp3filter.tjs` / `patch.tjs` 已能正确解码
//! （UTF-8 / UTF-16LE BOM），其中不含玩家可见正文，取词结果为空是预期行为。

use encoding_rs::Encoding;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Span {
    pub start: usize,
    pub end: usize,
}

#[derive(Debug, Clone)]
pub struct DecodedScript {
    pub text: String,
    pub encoding: &'static Encoding,
    pub had_bom: bool,
}

/// 按 BOM / UTF-8 合法性 / Shift-JIS 的顺序解码。
/// 日版 KiriKiri 脚本大多是 Shift-JIS，少数带 UTF-8 BOM。
pub fn decode_script(bytes: &[u8]) -> DecodedScript {
    if bytes.starts_with(&[0xef, 0xbb, 0xbf]) {
        let (text, _, _) = encoding_rs::UTF_8.decode(&bytes[3..]);
        return DecodedScript { text: text.into_owned(), encoding: encoding_rs::UTF_8, had_bom: true };
    }
    if bytes.starts_with(&[0xff, 0xfe]) {
        let (text, _, _) = encoding_rs::UTF_16LE.decode(&bytes[2..]);
        return DecodedScript { text: text.into_owned(), encoding: encoding_rs::UTF_16LE, had_bom: true };
    }
    if bytes.starts_with(&[0xfe, 0xff]) {
        let (text, _, _) = encoding_rs::UTF_16BE.decode(&bytes[2..]);
        return DecodedScript { text: text.into_owned(), encoding: encoding_rs::UTF_16BE, had_bom: true };
    }
    if std::str::from_utf8(bytes).is_ok() {
        let (text, _, _) = encoding_rs::UTF_8.decode(bytes);
        return DecodedScript { text: text.into_owned(), encoding: encoding_rs::UTF_8, had_bom: false };
    }
    let (text, _, _) = encoding_rs::SHIFT_JIS.decode(bytes);
    DecodedScript { text: text.into_owned(), encoding: encoding_rs::SHIFT_JIS, had_bom: false }
}

/// 回写脚本。若译文含源编码无法表示的字符，返回 `None`，调用方应改用 UTF-8 BOM。
pub fn encode_script(decoded: &DecodedScript) -> Option<Vec<u8>> {
    let (bytes, _, had_unrepresentable) = if decoded.had_bom && decoded.encoding == encoding_rs::UTF_8 {
        let (b, _, u) = encoding_rs::UTF_8.encode(&decoded.text);
        let mut out = vec![0xef, 0xbb, 0xbf];
        out.extend_from_slice(&b);
        return if u { None } else { Some(out) };
    } else {
        decoded.encoding.encode(&decoded.text)
    };
    if had_unrepresentable {
        None
    } else {
        Some(bytes.into_owned())
    }
}

/// 编码不下时改用 UTF-8 BOM（KiriKiri 能识别）。
pub fn encode_as_utf8_bom(text: &str) -> Vec<u8> {
    let mut out = vec![0xef, 0xbb, 0xbf];
    out.extend_from_slice(text.as_bytes());
    out
}

/// 找出 KAG 脚本里的正文区间（字节偏移，UTF-8 边界安全）。
///
/// 实测样本 1 的 `rule/about.ks` 显示 KAG 默认是 message 模式：
/// 正文直接写在源码行上（`Ver 1.0.0[r]`），并不总是包在 `[message]` 里。
/// 所以这里按「去掉注释与 `[...]` 标签后剩下的自由文本」来抓，
/// 同时跳过 `[iscript]…[endscript]` 内的 TJS 代码与 `*label` 行。
pub fn message_spans(text: &str) -> Vec<Span> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0usize;
    let mut run: Option<usize> = None;
    let mut in_block_comment = false;
    let mut in_iscript = false;
    let mut line_start = 0usize;

    macro_rules! flush {
        () => {
            if let Some(s) = run.take() {
                if i > s { out.push(Span { start: s, end: i }); }
            }
        };
    }

    while i < b.len() {
        if b[i] == b'\n' { line_start = i + 1; }
        if in_block_comment {
            if i + 1 < b.len() && b[i] == b'*' && b[i + 1] == b'/' {
                in_block_comment = false;
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }
        if in_iscript {
            if b[i..].starts_with(b"[endscript]") {
                in_iscript = false;
                i += b"[endscript]".len();
            } else {
                i += 1;
            }
            continue;
        }
        if i + 1 < b.len() && b[i] == b'/' && b[i + 1] == b'*' {
            flush!();
            in_block_comment = true;
            i += 2;
            continue;
        }
        if b[i..].starts_with(b"[iscript]") {
            flush!();
            in_iscript = true;
            i += b"[iscript]".len();
            continue;
        }
        if b[i] == b';' && b[line_start..i].iter().all(|c| c.is_ascii_whitespace()) {
            flush!();
            while i < b.len() && b[i] != b'\n' { i += 1; }
            continue;
        }
        if b[i] == b'[' {
            if let Some(rel) = text[i..].find(']') {
                flush!();
                i += rel + 1;
                continue;
            }
        }
        if b[i] == b'\n' || b[i] == b'\r' {
            flush!();
            i += 1;
            continue;
        }
        if run.is_none() { run = Some(i); }
        i += 1;
    }
    flush!();
    // KAG 的 *label 是跳转标签，不是正文
    out.retain(|s| !text[s.start..s.end].trim_start().starts_with('*'));
    out
}

/// 找 .tjs 里的字符串字面量内部区间（不含引号），供保守取词。
pub fn string_literal_spans(text: &str) -> Vec<Span> {
    let b = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0usize;
    while i < b.len() {
        if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'*' {
            i += 2;
            while i + 1 < b.len() && !(b[i] == b'*' && b[i + 1] == b'/') {
                i += 1;
            }
            i = (i + 2).min(b.len());
            continue;
        }
        if b[i] == b'/' && i + 1 < b.len() && b[i + 1] == b'/' {
            while i < b.len() && b[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if b[i] == b'"' || b[i] == b'\'' {
            let quote = b[i];
            let start = i + 1;
            i += 1;
            while i < b.len() {
                if b[i] == b'\\' {
                    i += 2;
                    continue;
                }
                if b[i] == quote {
                    break;
                }
                i += 1;
            }
            if i <= b.len() && start < i {
                out.push(Span { start, end: i.min(b.len()) });
            }
            i += 1;
            continue;
        }
        i += 1;
    }
    out
}

fn has_cjk(s: &str) -> bool {
    s.chars().any(|c| {
        let u = c as u32;
        (0x3040..=0x30ff).contains(&u) // 假名
            || (0x3400..=0x9fff).contains(&u) // CJK
            || (0xf900..=0xfaff).contains(&u)
    })
}

/// 把一段正文清理成取词 key。控制符（`\t` 等）原样保留。
pub fn clean_segment(raw: &str) -> Option<String> {
    let s = raw.trim_matches(|c: char| c.is_whitespace());
    if s.is_empty() || s.starts_with('&') || s.contains("://") {
        return None;
    }
    // 加密/损坏脚本解出的控制字符：不是玩家正文
    if s.chars().any(|c| {
        let u = c as u32;
        u < 0x20 && !matches!(c, '\t' | '\n' | '\r')
    }) {
        return None;
    }
    // 至少有一个「字」（字母或 CJK），纯标点/`}`/`//` 之类不是正文
    if !s.chars().any(|c| c.is_alphanumeric()) {
        return None;
    }
    // 加密/错解码产生的私用区、CJK 扩展 A 连片出现时判为乱码（与翻译表过滤同口径）
    if crate::trs::garbled_ratio(s) > 0.25 {
        return None;
    }
    // 代码行：赋值 / TJS 语句不是玩家正文
    if s.contains('=') || (s.contains('"') && s.trim_end().ends_with(';')) {
        return None;
    }
    // 路径 / 变量名 / 标识符：全由 ASCII 标识符字符组成，不是玩家正文
    if s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '/' | '\\' | '.' | ':' | '-')) {
        return None;
    }
    Some(s.to_string())
}

#[derive(Debug, Clone)]
pub struct TextItem {
    pub key: String,
    pub field: String,
    pub source: String,
}

/// 从一个已解码脚本里取词。`is_tjs` 时额外收含 CJK 的字符串字面量。
pub fn extract_items(text: &str, source: &str, is_tjs: bool) -> Vec<TextItem> {
    let mut out = Vec::new();
    // .tjs 是 TJS 代码（// 注释、大括号、函数名），按自由文本抓会全是噪音；
    // 只收含 CJK 的字符串字面量。.ks 才按 KAG 正文抓。
    if !is_tjs {
        for span in message_spans(text) {
            if let Some(key) = clean_segment(&text[span.start..span.end]) {
                out.push(TextItem { key, field: "message".to_string(), source: source.to_string() });
            }
        }
    }
    if is_tjs {
        for span in string_literal_spans(text) {
            let seg = &text[span.start..span.end];
            if !has_cjk(seg) {
                continue;
            }
            if let Some(key) = clean_segment(seg) {
                out.push(TextItem { key, field: "string".to_string(), source: source.to_string() });
            }
        }
    }
    out
}

/// 把 `{原文:译文}` 应用到脚本：只在正文区间内替换，不碰变量名和标签属性。
/// 返回（新文本，替换次数）。
pub fn apply_to_script(text: &str, table: &std::collections::BTreeMap<String, String>, is_tjs: bool) -> (String, usize) {
    let mut spans: Vec<Span> = if is_tjs {
        Vec::new()
    } else {
        message_spans(text)
            .into_iter()
            .filter(|s| clean_segment(&text[s.start..s.end]).is_some())
            .collect()
    };
    if is_tjs {
        spans.extend(
            string_literal_spans(text)
                .into_iter()
                .filter(|s| has_cjk(&text[s.start..s.end]) && clean_segment(&text[s.start..s.end]).is_some()),
        );
    }
    if spans.is_empty() || table.is_empty() {
        return (text.to_string(), 0);
    }
    spans.sort_by_key(|s| s.start);
    // 合并重叠区间
    let mut merged: Vec<Span> = Vec::new();
    for s in spans {
        if let Some(last) = merged.last_mut() {
            if s.start <= last.end {
                last.end = last.end.max(s.end);
                continue;
            }
        }
        merged.push(s);
    }

    let mut keys: Vec<&String> = table.keys().collect();
    keys.sort_by(|a, b| b.len().cmp(&a.len()));

    let mut reps: Vec<(usize, usize, String)> = Vec::new();
    for span in &merged {
        let seg = &text[span.start..span.end];
        for key in &keys {
            if key.is_empty() {
                continue;
            }
            for (rel, _) in seg.match_indices(key.as_str()) {
                let start = span.start + rel;
                let end = start + key.len();
                // 长 key 优先；已被覆盖的区间不再重复替换
                if reps.iter().any(|(s, e, _)| start < *e && *s < end) {
                    continue;
                }
                reps.push((start, end, table[key.as_str()].clone()));
            }
        }
    }
    if reps.is_empty() {
        return (text.to_string(), 0);
    }
    let count = reps.len();
    reps.sort_by_key(|r| std::cmp::Reverse(r.0));
    let mut out = text.to_string();
    for (start, end, value) in reps {
        out.replace_range(start..end, &value);
    }
    (out, count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_utf8_bom_utf16le_and_shiftjis() {
        let bom = decode_script(&[0xef, 0xbb, 0xbf, 0x41, 0x42]);
        assert_eq!(bom.text, "AB");
        assert!(bom.had_bom);

        let mut u16le = vec![0xff, 0xfe];
        for u in "あい".encode_utf16() {
            u16le.extend_from_slice(&u.to_le_bytes());
        }
        assert_eq!(decode_script(&u16le).text, "あい");

        // Shift-JIS 的「こんにちは」
        let sjis = [0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd];
        assert_eq!(decode_script(&sjis).text, "こんにちは");
    }

    #[test]
    fn extracts_kag_message_text_and_keeps_control_escapes() {
        let src = "[Message]\nこんにちは\\t世界[r]\n次の行[l]\n[Image file=bg.png]\n; 这是对白\n二行目[p]";
        let items = extract_items(src, "a.ks", false);
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, ["こんにちは\\t世界", "次の行", "二行目"]);
        assert!(items.iter().all(|i| i.field == "message"));
        assert!(keys.iter().all(|k| !k.contains("bg.png") && !k.contains("这是对白")));
    }

    #[test]
    fn ignores_comments_variables_and_paths() {
        let src = "/* 注释 */\n[message]\nvar = \"Data/a.ks\";\n真の台詞[r]\n[/message]";
        let items = extract_items(src, "b.ks", false);
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, ["真の台詞"]);
        assert!(clean_segment("Data/a.ks").is_none());
        assert!(clean_segment("some_variable_name").is_none());
        assert!(clean_segment("&f.text").is_none());
    }

    #[test]
    fn tjs_extracts_only_cjk_string_literals() {
        let src = "var path = \"Data/a.ks\";\nvar s = \"欢迎回来\";\nvar n = \"name\";";
        let items = extract_items(src, "x.tjs", true);
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, ["欢迎回来"]);
    }

    #[test]
    fn apply_replaces_only_inside_message_bodies() {
        let src = "[message]\nこんにちは[l]\n[/message]\nvar s = \"こんにちは\";";
        let table: std::collections::BTreeMap<String, String> =
            [("こんにちは".to_string(), "你好".to_string())].into_iter().collect();
        let (out, n) = apply_to_script(src, &table, false);
        assert_eq!(n, 1);
        assert!(out.contains("你好[l]"));
        assert!(out.contains("var s = \"こんにちは\";"), "变量里的同名字符串不该被改");
    }

    #[test]
    fn apply_longest_key_first_avoids_overlap() {
        let src = "[message]\nあいうえお[r]";
        let table: std::collections::BTreeMap<String, String> = [
            ("あいうえお".to_string(), "一二三四五".to_string()),
            ("あい".to_string(), "短".to_string()),
        ]
        .into_iter()
        .collect();
        let (out, n) = apply_to_script(src, &table, false);
        assert_eq!(n, 1);
        assert!(out.contains("一二三四五"), "实际: {out:?}");
    }

    #[test]
    fn roundtrip_encoding_preserves_text() {
        let decoded = decode_script(&[0xef, 0xbb, 0xbf, 0x41, 0x42]);
        let bytes = encode_script(&decoded).unwrap();
        assert_eq!(decode_script(&bytes).text, "AB");
    }
}
