//! Wolf RPG 脚本文本（.sn / .txt）的解码、取词与回写
//!
//! 【按公开格式规范实现，无真实样本，未真机验证】
//! MTool 逆向结论：wolfHook.dll 拦截 CreateFileW 读 `Data/` 目录，脚本从 Data/ 读取；
//! Wolf 文本常见扩展 `.sn` / `.txt`，以「可读文本文件里的日文正文」为主。
//!
//! 取词口径（保守）：逐行扫描，只收含日文（假名/汉字）的非空行；
//! `\n`、`\\`、`\c[...]` 这类控制符**原样保留**，不做归一化 —— key 规范属于翻译层。
//! 编码：先认 UTF-8（含 BOM），否则按 Shift-JIS（日文原版常见）解码；
//! 回写优先原编码，译文含原编码无法表示的字符时改 UTF-8 BOM。

use std::collections::BTreeMap;

use encoding_rs::{SHIFT_JIS, UTF_8};

#[derive(Debug, Clone)]
pub struct Decoded {
    pub text: String,
    /// `utf-8` / `utf-8-bom` / `shift-jis` / `shift-jis-lossy`
    pub encoding: String,
    pub bom: bool,
}

pub fn decode(bytes: &[u8]) -> Decoded {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (s, _, _) = UTF_8.decode(&bytes[3..]);
        return Decoded { text: s.into_owned(), encoding: "utf-8-bom".into(), bom: true };
    }
    if let Ok(s) = std::str::from_utf8(bytes) {
        return Decoded { text: s.to_string(), encoding: "utf-8".into(), bom: false };
    }
    let (s, _, had_errors) = SHIFT_JIS.decode(bytes);
    Decoded {
        text: s.into_owned(),
        encoding: if had_errors { "shift-jis-lossy" } else { "shift-jis" }.into(),
        bom: false,
    }
}

/// 回写为原编码。`None` 表示译文含原编码无法表示的字符，调用方应改 UTF-8 BOM。
pub fn encode(d: &Decoded) -> Option<Vec<u8>> {
    if d.encoding.starts_with("utf-8") {
        let mut out = Vec::with_capacity(d.text.len() + 3);
        if d.bom {
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
        }
        out.extend_from_slice(d.text.as_bytes());
        Some(out)
    } else {
        let (bytes, _, unmappable) = SHIFT_JIS.encode(&d.text);
        if unmappable {
            None
        } else {
            Some(bytes.into_owned())
        }
    }
}

pub fn encode_utf8_bom(text: &str) -> Vec<u8> {
    let mut out = vec![0xEF, 0xBB, 0xBF];
    out.extend_from_slice(text.as_bytes());
    out
}

/// 行内是否含日文假名/汉字（含全角片假名）。用来把正文与命令/路径行分开。
pub fn has_japanese(s: &str) -> bool {
    s.chars().any(|c| {
        let u = c as u32;
        (0x3040..=0x30FF).contains(&u) // 平假名 / 片假名
            || (0x3400..=0x4DBF).contains(&u) // CJK 扩展 A
            || (0x4E00..=0x9FFF).contains(&u) // CJK 基本区
            || (0xF900..=0xFAFF).contains(&u) // CJK 兼容表意文字
            || (0xFF66..=0xFF9F).contains(&u) // 半角片假名
    })
}

#[derive(Debug, Clone)]
pub struct TextItem {
    /// 原文（含控制符，原样保留）
    pub key: String,
    pub field: String,
    pub source: String,
    /// 1-based 行号，便于人工核对
    pub line: usize,
    pub code: String,
}

pub fn extract_items(text: &str, source: &str) -> Vec<TextItem> {
    text.lines()
        .enumerate()
        .filter_map(|(idx, raw)| {
            let line = raw.strip_suffix('\r').unwrap_or(raw);
            let trimmed = line.trim();
            if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with("//") {
                return None;
            }
            if !has_japanese(trimmed) {
                return None;
            }
            Some(TextItem {
                key: line.to_string(),
                field: "line".to_string(),
                source: source.to_string(),
                line: idx + 1,
                code: "line".to_string(),
            })
        })
        .collect()
}

/// 单遍、最长优先、不重叠替换：控制符原样留存，译文不会被后续较短的 key 二次替换。
fn replace_longest(text: &str, keys: &[&String], table: &BTreeMap<String, String>) -> (String, usize) {
    let mut out = String::with_capacity(text.len());
    let mut count = 0usize;
    let mut i = 0usize;
    while i < text.len() {
        let mut hit: Option<&str> = None;
        for k in keys {
            if text[i..].starts_with(k.as_str()) {
                hit = Some(k.as_str());
                break;
            }
        }
        if let Some(k) = hit {
            out.push_str(&table[k]);
            i += k.len();
            count += 1;
        } else {
            let ch = text[i..].chars().next().expect("i < len 保证还有字符");
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    (out, count)
}

pub fn apply_to_text(text: &str, table: &BTreeMap<String, String>) -> (String, usize) {
    let mut keys: Vec<&String> = table.keys().filter(|k| !k.is_empty()).collect();
    keys.sort_by(|a, b| b.len().cmp(&a.len()));
    replace_longest(text, &keys, table)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decode_utf8_bom_strips_marker() {
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice("こんにちは".as_bytes());
        let d = decode(&bytes);
        assert_eq!(d.text, "こんにちは");
        assert_eq!(d.encoding, "utf-8-bom");
        assert!(d.bom);
        assert_eq!(encode(&d).unwrap(), bytes);
    }

    #[test]
    fn decode_shift_jis_japanese() {
        let (bytes, _, _) = SHIFT_JIS.encode("こんにちは");
        let d = decode(&bytes);
        assert_eq!(d.text, "こんにちは");
        assert_eq!(d.encoding, "shift-jis");
        assert_eq!(encode(&d).unwrap(), bytes.into_owned());
    }

    #[test]
    fn extract_items_keeps_control_codes_and_skips_non_japanese() {
        let src = "\\n「こんにちは」\\\\\n; 注释\nhello world\n\n";
        let items = extract_items(src, "Data/Test.sn");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "\\n「こんにちは」\\\\");
        assert_eq!(items[0].line, 1);
        assert_eq!(items[0].field, "line");
        assert_eq!(items[0].source, "Data/Test.sn");
    }

    #[test]
    fn apply_to_text_replaces_longest_first_and_preserves_controls() {
        let table: BTreeMap<String, String> = [
            ("こんにちは".to_string(), "你好".to_string()),
            ("こん".to_string(), "短".to_string()),
        ]
        .into_iter()
        .collect();
        let (out, n) = apply_to_text("\\n「こんにちは」\\\\", &table);
        assert_eq!(n, 1);
        assert_eq!(out, "\\n「你好」\\\\");
    }

    #[test]
    fn encode_falls_back_to_utf8_bom_when_unmappable() {
        let d = Decoded {
            text: "你好".to_string(),
            encoding: "shift-jis".to_string(),
            bom: false,
        };
        assert!(encode(&d).is_none());
        let fallback = encode_utf8_bom(&d.text);
        assert!(fallback.starts_with(&[0xEF, 0xBB, 0xBF]));
        assert!(String::from_utf8_lossy(&fallback[3..]).contains("你好"));
    }
}
