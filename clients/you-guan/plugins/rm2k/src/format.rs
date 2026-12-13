//! RPG Maker 2000/2003 数据文件（LDB / LMT / LMU）读取与回写。
//!
//! 【本机无样本，按 LDB/LMU 格式规范实现，未真机验证】
//!
//! 设计取舍（写在这里，免得日后误以为这是逐字节复原官方解析器）：
//! - 只依赖公开的格式事实：文件头是 `LDB 1.02` / `LDB 1.10`，主体是 **32 位小端长度前缀的变长记录**，
//!   事件命令体里的字符串同样是 `[u32 len][bytes]`。不硬编码未核实的段布局与字段序号。
//! - 容错优先：遇到未知段、异常长度、未知命令码就按字节重新同步继续扫，绝不整体失败。
//! - 事件命令按公开命令码识别字段：101/401 → `message`，102/405 → `choice`，103/104 → `input`。
//! - 文本严格判定 UTF-8 优先、Shift-JIS 次之；回写沿用该条的原编码，避免整文件换码。
//! - 长度变化时，把 delta 累加到该字符串的长度前缀及其全部上层前缀（含命令 size）；
//!   `equal_length_only` 模式退化成「只做等长替换 + 明确警告」。

use std::collections::BTreeMap;

use encoding_rs::SHIFT_JIS;

/// LDB / LMU 文件头固定 8 字节，例如 `LDB 1.02`、`LMU 1.10`。
pub const HEADER_LEN: usize = 8;
/// 单条记录的长度上限，防止损坏文件诱导巨额分配。
pub const MAX_RECORD: usize = 16 * 1024 * 1024;
/// 单条文本的长度上限，超过就当作二进制噪声。
pub const MAX_STRING_LEN: usize = 8192;
/// 递归层数上限（嵌套记录/命令）。
pub const MAX_DEPTH: usize = 24;
/// 单文件取词上限，防御异常数据。
pub const MAX_STRINGS: usize = 200_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EngineVariant {
    TwoK,
    TwoK3,
}

impl EngineVariant {
    pub fn engine_id(self) -> &'static str {
        match self {
            EngineVariant::TwoK => "rpgmaker-2k",
            EngineVariant::TwoK3 => "rpgmaker-2k3",
        }
    }

    pub fn display_name(self) -> &'static str {
        match self {
            EngineVariant::TwoK => "RPG Maker 2000",
            EngineVariant::TwoK3 => "RPG Maker 2003",
        }
    }
}

#[derive(Debug, Clone)]
pub struct Header {
    pub variant: EngineVariant,
    /// 形如 `1.02` / `1.10`。
    pub version: String,
    /// 原始 8 字节的可读形式，放进 evidence。
    pub raw: String,
}

/// 解析 LDB 文件头。`LDB 1.0x` → RM2K，`LDB 1.1x` → RM2K3。
pub fn parse_ldb_header(data: &[u8]) -> Result<Header, String> {
    if data.len() < HEADER_LEN {
        return Err(format!("LDB 文件过短（{} 字节，需要至少 8）", data.len()));
    }
    if !data.starts_with(b"LDB 1.") {
        return Err(format!("不是 LDB 1.x 头: {}", hex(&data[..HEADER_LEN])));
    }
    let minor = &data[6..8];
    if !minor.iter().all(|b| b.is_ascii_digit()) {
        return Err(format!("LDB 版本号非法: {}", hex(minor)));
    }
    let minor_str = std::str::from_utf8(minor).unwrap_or("");
    let variant = match minor_str {
        "00" | "01" | "02" | "03" | "04" | "05" | "06" | "07" | "08" | "09" => EngineVariant::TwoK,
        "10" | "11" | "12" | "13" => EngineVariant::TwoK3,
        _ => return Err(format!("未知 LDB 版本 1.{minor_str}")),
    };
    Ok(Header {
        variant,
        version: format!("1.{minor_str}"),
        raw: String::from_utf8_lossy(&data[..HEADER_LEN]).to_string(),
    })
}

pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect::<Vec<_>>().join(" ")
}

fn read_u32(data: &[u8], offset: usize) -> u32 {
    let b: [u8; 4] = data[offset..offset + 4].try_into().expect("调用方必须保证 4 字节可读");
    u32::from_le_bytes(b)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TextEncoding {
    Utf8,
    ShiftJis,
}

/// 严格文本判定：含 NUL 的一律不是文本；控制字符占比过高也拒绝。
/// 这样扫描二进制段里的随机 `[u32 len][bytes]` 时不会误把机器码当译文。
fn is_texty(s: &str) -> bool {
    if s.trim().is_empty() {
        return false;
    }
    let mut bad = 0usize;
    for c in s.chars() {
        if c.is_control() && !matches!(c, '\n' | '\r' | '\t') {
            bad += 1;
        }
    }
    (bad as f32) / s.chars().count().max(1) as f32 <= 0.05
}

pub fn decode_text(bytes: &[u8]) -> Option<(String, TextEncoding)> {
    if bytes.len() < 2 || bytes.len() > MAX_STRING_LEN {
        return None;
    }
    if bytes.iter().any(|&b| b == 0) {
        return None;
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        if is_texty(s) {
            return Some((s.to_string(), TextEncoding::Utf8));
        }
    }
    if let Some(cow) = SHIFT_JIS.decode_without_bom_handling_and_without_replacement(bytes) {
        if is_texty(&cow) {
            return Some((cow.into_owned(), TextEncoding::ShiftJis));
        }
    }
    None
}

/// 公开的事件命令码 → 字段标签。只认可能承载玩家可见文本的命令。
fn field_for_command(code: u32) -> Option<&'static str> {
    match code {
        101 | 401 => Some("message"),
        102 | 405 => Some("choice"),
        103 | 104 => Some("input"),
        _ => None,
    }
}

/// 一条被定位的字符串。偏移均为相对文件开头的绝对字节偏移。
#[derive(Debug, Clone)]
pub struct StringHit {
    pub text: String,
    pub encoding: TextEncoding,
    /// 本字符串自己的 u32 长度前缀偏移。
    pub prefix_offset: usize,
    pub content_offset: usize,
    pub content_len: usize,
    pub field: String,
    pub code: u32,
    pub source: String,
    /// 上层 u32 长度前缀偏移（外层记录、命令 size）。长度变化时要一起加 delta。
    pub ancestors: Vec<usize>,
}

/// 容错扫描 `[u32 len][record]` 树，抽出其中的文本记录。
/// `start` 通常传 8（跳过文件头）。
pub fn scan(
    data: &[u8],
    source: &str,
    start: usize,
    end: usize,
    default_field: &str,
    hits: &mut Vec<StringHit>,
) {
    walk(
        data,
        source,
        start.min(data.len()),
        end.min(data.len()),
        0,
        &[],
        default_field,
        0,
        hits,
    );
}

fn walk(
    data: &[u8],
    source: &str,
    start: usize,
    end: usize,
    depth: usize,
    ancestors: &[usize],
    field: &str,
    code: u32,
    hits: &mut Vec<StringHit>,
) {
    if depth > MAX_DEPTH || hits.len() >= MAX_STRINGS {
        return;
    }
    let mut pos = start;
    while pos + 4 <= end && hits.len() < MAX_STRINGS {
        let first = read_u32(data, pos);

        // 事件命令：`[code u32][size u32][body]`，size 只计 body。
        if pos + 8 <= end {
            if let Some(cmd_field) = field_for_command(first) {
                let size = read_u32(data, pos + 4) as usize;
                if size > 0 && size <= MAX_RECORD && pos + 8 + size <= end {
                    let mut anc = ancestors.to_vec();
                    anc.push(pos + 4); // 命令 size 也是长度前缀
                    walk(
                        data,
                        source,
                        pos + 8,
                        pos + 8 + size,
                        depth + 1,
                        &anc,
                        cmd_field,
                        first,
                        hits,
                    );
                    pos += 8 + size;
                    continue;
                }
            }
        }

        let len = first as usize;
        if len >= 2 && len <= MAX_RECORD && pos + 4 + len <= end {
            let content_start = pos + 4;
            let content_end = content_start + len;
            if let Some((text, encoding)) = decode_text(&data[content_start..content_end]) {
                hits.push(StringHit {
                    text,
                    encoding,
                    prefix_offset: pos,
                    content_offset: content_start,
                    content_len: len,
                    field: field.to_string(),
                    code,
                    source: source.to_string(),
                    ancestors: ancestors.to_vec(),
                });
                pos = content_end;
                continue;
            }
            // 不是文本就当成容器继续往里找；把本记录前缀记为上层。
            if len >= 4 {
                let mut anc = ancestors.to_vec();
                anc.push(pos);
                walk(
                    data,
                    source,
                    content_start,
                    content_end,
                    depth + 1,
                    &anc,
                    field,
                    code,
                    hits,
                );
            }
            pos = content_end;
        } else {
            // 未知段/异常长度：逐字节重新同步，而不是整体失败。
            pos += 1;
        }
    }
}

#[derive(Debug, Default)]
pub struct RewriteStats {
    pub replaced: usize,
    pub equal_length: usize,
    pub length_changed: usize,
    pub skipped_length_change: usize,
    pub skipped_too_long: usize,
}

pub struct RewriteOutput {
    pub data: Vec<u8>,
    pub stats: RewriteStats,
    pub warnings: Vec<String>,
    /// 成功写入的译文，供回读自校验。
    pub new_texts: Vec<String>,
    /// 实际写入的字节（可能已从 UTF-8 转回 Shift-JIS），供编码无关的自校验。
    pub new_byte_tokens: Vec<Vec<u8>>,
}

/// 按长度前缀链回写译文。
///
/// - `equal_length_only = false`：变长时把 delta 累加到字符串前缀与所有上层前缀；
/// - `equal_length_only = true`：退化成只做等长替换，变长的条目跳过并给明确警告。
pub fn rewrite(
    data: &[u8],
    hits: &[StringHit],
    table: &BTreeMap<String, String>,
    equal_length_only: bool,
) -> RewriteOutput {
    let mut deltas: BTreeMap<usize, i64> = BTreeMap::new();
    // offset -> (原文件里被替换的字节数, 新字节)
    let mut content_edits: BTreeMap<usize, (usize, Vec<u8>)> = BTreeMap::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut stats = RewriteStats::default();
    let mut new_texts: Vec<String> = Vec::new();
    let mut new_byte_tokens: Vec<Vec<u8>> = Vec::new();

    for h in hits {
        let Some(new_text) = table.get(&h.text) else {
            continue;
        };
        let new_bytes = match h.encoding {
            TextEncoding::Utf8 => new_text.as_bytes().to_vec(),
            TextEncoding::ShiftJis => {
                let (bytes, _, unrepresentable) = SHIFT_JIS.encode(new_text);
                if unrepresentable {
                    warnings.push(format!(
                        "「{}」的译文含 Shift-JIS 无法表示的字符，该条按 UTF-8 写入（混合编码，需真机验证）",
                        h.text
                    ));
                    new_text.as_bytes().to_vec()
                } else {
                    bytes.into_owned()
                }
            }
        };
        if new_bytes.len() > MAX_STRING_LEN {
            stats.skipped_too_long += 1;
            warnings.push(format!(
                "「{}」的译文 {} 字节超过上限 {MAX_STRING_LEN}，已跳过",
                h.text,
                new_bytes.len()
            ));
            continue;
        }
        // 嵌套命中可能落到同一偏移，只处理首次。
        if content_edits.contains_key(&h.content_offset) {
            continue;
        }

        let delta = new_bytes.len() as i64 - h.content_len as i64;
        if delta != 0 && equal_length_only {
            stats.skipped_length_change += 1;
            continue;
        }
        if delta != 0 {
            stats.length_changed += 1;
            *deltas.entry(h.prefix_offset).or_insert(0) += delta;
            for &anc in &h.ancestors {
                *deltas.entry(anc).or_insert(0) += delta;
            }
        } else {
            stats.equal_length += 1;
        }
        content_edits.insert(h.content_offset, (h.content_len, new_bytes.clone()));
        new_texts.push(new_text.clone());
        new_byte_tokens.push(new_bytes);
        stats.replaced += 1;
    }

    if stats.skipped_length_change > 0 {
        warnings.push(format!(
            "等长替换模式：{} 条译文因长度变化被跳过（上层长度前缀未更新）",
            stats.skipped_length_change
        ));
    }

    // 合并编辑：长度前缀写「原值 + 累加 delta」，正文写新字节。
    // old_len 是这段编辑在**原文件**里占据的长度 —— 变长时必须整段替换，
    // 否则旧正文会残留一截（曾经因此产物比预期多出几个字节）。
    struct Edit {
        offset: usize,
        old_len: usize,
        new: Vec<u8>,
    }
    let mut edits: Vec<Edit> = Vec::new();
    for (offset, delta) in deltas {
        let old = read_u32(data, offset) as i64;
        let new = old + delta;
        if new < 0 || new > u32::MAX as i64 {
            warnings.push(format!("偏移 {offset} 的长度前缀溢出（{old} + {delta}），已跳过"));
            continue;
        }
        edits.push(Edit {
            offset,
            old_len: 4,
            new: (new as u32).to_le_bytes().to_vec(),
        });
    }
    for (offset, (old_len, bytes)) in content_edits {
        edits.push(Edit {
            offset,
            old_len,
            new: bytes,
        });
    }
    edits.sort_by_key(|e| e.offset);

    let mut out = Vec::with_capacity(data.len());
    let mut cursor = 0usize;
    for e in &edits {
        if e.offset < cursor || e.offset + e.old_len > data.len() {
            warnings.push(format!("偏移 {} 的编辑重叠或越界，已跳过", e.offset));
            continue;
        }
        out.extend_from_slice(&data[cursor..e.offset]);
        out.extend_from_slice(&e.new);
        cursor = e.offset + e.old_len;
    }
    out.extend_from_slice(&data[cursor..]);

    RewriteOutput {
        data: out,
        stats,
        warnings,
        new_texts,
        new_byte_tokens,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rec(payload: &[u8]) -> Vec<u8> {
        let mut v = Vec::new();
        v.extend_from_slice(&(payload.len() as u32).to_le_bytes());
        v.extend_from_slice(payload);
        v
    }

    fn cmd(code: u32, body: &[u8]) -> Vec<u8> {
        let mut v = Vec::new();
        v.extend_from_slice(&code.to_le_bytes());
        v.extend_from_slice(&(body.len() as u32).to_le_bytes());
        v.extend_from_slice(body);
        v
    }

    /// 合成 LDB：头 + 一条数据库名 + 一条含 401 文字命令的公共事件 + 未知段。
    fn sample_ldb() -> Vec<u8> {
        let mut v = b"LDB 1.02".to_vec();
        v.extend(rec(&rec("アイテム".as_bytes())));
        v.extend(rec(&cmd(401, &rec("こんにちは".as_bytes()))));
        v.extend_from_slice(&[0xff, 0xff, 0xff, 0xff, 0x01, 0x02]);
        v
    }

    #[test]
    fn ldb_header_distinguishes_2k_and_2k3() {
        let h2k = parse_ldb_header(b"LDB 1.02-rest").unwrap();
        assert_eq!(h2k.variant, EngineVariant::TwoK);
        assert_eq!(h2k.variant.engine_id(), "rpgmaker-2k");
        assert_eq!(h2k.variant.display_name(), "RPG Maker 2000");
        assert_eq!(h2k.version, "1.02");

        let h2k3 = parse_ldb_header(b"LDB 1.10-rest").unwrap();
        assert_eq!(h2k3.variant, EngineVariant::TwoK3);
        assert_eq!(h2k3.variant.engine_id(), "rpgmaker-2k3");
        assert_eq!(h2k3.version, "1.10");
    }

    #[test]
    fn ldb_header_rejects_garbage_and_short_input() {
        assert!(parse_ldb_header(b"LDB 1.02").is_ok());
        assert!(parse_ldb_header(b"LDB 1.0").is_err());
        assert!(parse_ldb_header(b"RGSSADxx").is_err());
        assert!(parse_ldb_header(b"LDB 1.AA").is_err());
    }

    #[test]
    fn scan_extracts_event_text_and_skips_unknown_segments() {
        let data = sample_ldb();
        let mut hits = Vec::new();
        scan(&data, "RPG_RT.ldb", HEADER_LEN, data.len(), "name", &mut hits);
        assert_eq!(hits.len(), 2);
        let msg = hits.iter().find(|h| h.text == "こんにちは").unwrap();
        assert_eq!(msg.field, "message");
        assert_eq!(msg.code, 401);
        assert_eq!(msg.encoding, TextEncoding::Utf8);
        assert_eq!(msg.ancestors.len(), 2, "外层记录 + 命令 size 都应是上层前缀");
    }

    #[test]
    fn scan_recognizes_choice_command() {
        let mut data = b"LMU 1.02".to_vec();
        let body = rec("はい".as_bytes());
        let choices = [body.clone(), rec("いいえ".as_bytes())].concat();
        data.extend(rec(&cmd(102, &choices)));
        let mut hits = Vec::new();
        scan(&data, "Map001.lmu", HEADER_LEN, data.len(), "text", &mut hits);
        assert_eq!(hits.len(), 2);
        assert!(hits.iter().all(|h| h.field == "choice"));
    }

    #[test]
    fn decode_text_handles_shift_jis_and_rejects_binary() {
        let sjis = SHIFT_JIS.encode("こんにちは").0.into_owned();
        let (text, enc) = decode_text(&sjis).unwrap();
        assert_eq!(text, "こんにちは");
        assert_eq!(enc, TextEncoding::ShiftJis);
        assert!(decode_text(&[0x00, 0x01, 0x02, 0x03]).is_none());
        assert!(decode_text(&[]).is_none());
    }

    #[test]
    fn rewrite_adjusts_ancestor_length_prefixes() {
        let data = sample_ldb();
        let mut hits = Vec::new();
        scan(&data, "RPG_RT.ldb", HEADER_LEN, data.len(), "name", &mut hits);
        let target = hits.iter().find(|h| h.text == "こんにちは").unwrap();
        let ancestors = target.ancestors.clone();
        let old_prefix = target.prefix_offset;
        let old_prefix_value = read_u32(&data, old_prefix);

        let table: BTreeMap<String, String> =
            [("こんにちは".to_string(), "你好世界".to_string())].into_iter().collect();
        let out = rewrite(&data, &hits, &table, false);
        assert_eq!(out.stats.replaced, 1);
        assert_eq!(out.stats.length_changed, 1);
        assert!(out.new_texts.iter().any(|t| t == "你好世界"));

        let delta = "你好世界".len() as i64 - "こんにちは".len() as i64;
        assert_eq!(out.data.len() as i64, data.len() as i64 + delta);
        assert_eq!(read_u32(&out.data, old_prefix) as i64, old_prefix_value as i64 + delta);
        for &a in &ancestors {
            assert_eq!(read_u32(&out.data, a) as i64, read_u32(&data, a) as i64 + delta);
        }

        let mut again = Vec::new();
        scan(&out.data, "RPG_RT.ldb", HEADER_LEN, out.data.len(), "name", &mut again);
        assert!(again.iter().any(|h| h.text == "你好世界"));
        assert!(!again.iter().any(|h| h.text == "こんにちは"));
    }

    #[test]
    fn equal_length_rewrite_leaves_prefixes_untouched() {
        let mut data = b"LDB 1.02".to_vec();
        data.extend(rec(&rec("アイテム".as_bytes())));
        let mut hits = Vec::new();
        scan(&data, "RPG_RT.ldb", HEADER_LEN, data.len(), "name", &mut hits);
        let table: BTreeMap<String, String> =
            [("アイテム".to_string(), "ABCDEFGHIJKL".to_string())].into_iter().collect();
        let out = rewrite(&data, &hits, &table, false);
        assert_eq!(out.stats.equal_length, 1);
        assert_eq!(out.stats.length_changed, 0);
        assert_eq!(out.data.len(), data.len());
        let mut again = Vec::new();
        scan(&out.data, "RPG_RT.ldb", HEADER_LEN, out.data.len(), "name", &mut again);
        assert!(again.iter().any(|h| h.text == "ABCDEFGHIJKL"));
    }

    #[test]
    fn equal_length_only_mode_skips_changed_length_with_warning() {
        let data = sample_ldb();
        let mut hits = Vec::new();
        scan(&data, "RPG_RT.ldb", HEADER_LEN, data.len(), "name", &mut hits);
        let table: BTreeMap<String, String> =
            [("こんにちは".to_string(), "你好世界".to_string())].into_iter().collect();
        let out = rewrite(&data, &hits, &table, true);
        assert_eq!(out.stats.replaced, 0);
        assert_eq!(out.stats.skipped_length_change, 1);
        assert_eq!(out.data, data, "等长模式不应改动任何字节");
        assert!(out.warnings.iter().any(|w| w.contains("等长替换模式")));
    }

    #[test]
    fn rewrite_does_not_touch_unmatched_strings() {
        let data = sample_ldb();
        let mut hits = Vec::new();
        scan(&data, "RPG_RT.ldb", HEADER_LEN, data.len(), "name", &mut hits);
        let table: BTreeMap<String, String> =
            [("不存在的原文".to_string(), "译文".to_string())].into_iter().collect();
        let out = rewrite(&data, &hits, &table, false);
        assert_eq!(out.stats.replaced, 0);
        assert_eq!(out.data, data);
    }
}
