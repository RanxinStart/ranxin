//! Ren'Py `.rpy` 源码的对话取词与回写。
//!
//! 本机无真实样本，按公开格式规范实现，未真机验证。
//!
//! 口径（刻意保守，宁可漏不可脏）：
//! - 只把「台词行」当正文：行首可选一个角色标识符，紧跟一个字符串字面量，
//!   字符串之后只能是空白、`#` 行尾注释或菜单选项的 `:`。
//! - `#` 注释（整行与行尾）跳过，字符串内部的 `#` 不算注释。
//! - 赋值（`$`）、`label` / `python` / `scene` 等语句行不当正文；
//!   `python:` 代码块内的缩进行整体跳过。
//! - 支持 `"` / `'` 与三引号多行字符串；`\"` / `\\` / `\n` 等转义按 Ren'Py 语义解码，
//!   回写时重新转义，因此译文里的引号、反斜杠与换行不会破坏脚本语法。
//! - 除字面量内容区间外的字节一律原样保留（缩进、CRLF、注释、代码都不动）。

use std::collections::BTreeMap;

use crate::trs::garbled_ratio;

/// 字符串字面量在源文本中的位置（字节偏移，UTF-8 边界安全）。
#[derive(Debug, Clone, Copy)]
struct Lit {
    quote: u8,
    triple: bool,
    content_start: usize,
    content_end: usize,
    end: usize, // 闭合引号之后
}

#[derive(Debug, Clone)]
pub struct TextItem {
    pub key: String,
    pub field: String,
    pub source: String,
}

#[derive(Debug, Clone)]
pub struct Decoded {
    pub text: String,
    pub bom: bool,
}

/// 非正文的语句关键字。角色名恰好撞上这些词时会被漏收，保守起见不猜。
const NON_DIALOGUE: &[&str] = &[
    "label", "menu", "if", "elif", "else", "while", "for", "python", "init", "define",
    "default", "screen", "style", "transform", "image", "layeredimage", "call", "jump",
    "return", "pass", "scene", "show", "hide", "with", "play", "stop", "queue", "voice",
    "window", "pause", "set", "use", "theme", "camera", "translate", "testcase", "text",
];

/// UTF-8（Ren'Py 源码的标准编码），可选 BOM。非法字节用替换符而非失败，
/// 这样取词不会因单个坏字节整文件崩掉；回写时同样按 UTF-8 输出。
pub fn decode_source(bytes: &[u8]) -> Decoded {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        Decoded { text: String::from_utf8_lossy(&bytes[3..]).into_owned(), bom: true }
    } else {
        Decoded { text: String::from_utf8_lossy(bytes).into_owned(), bom: false }
    }
}

pub fn encode_source(text: &str, bom: bool) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len() + 3);
    if bom {
        out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    }
    out.extend_from_slice(text.as_bytes());
    out
}

fn line_end_at(text: &str, pos: usize) -> usize {
    text[pos..].find('\n').map(|p| pos + p).unwrap_or(text.len())
}

/// 解析从 `start` 起的一个字符串字面量。转义的引号不闭合字符串；
/// 单引号字面量不允许跨行（跨行用三引号）。
fn parse_lit(text: &str, start: usize) -> Option<Lit> {
    let b = text.as_bytes();
    let q = *b.get(start)?;
    if q != b'"' && q != b'\'' {
        return None;
    }
    let triple = b.get(start + 1) == Some(&q) && b.get(start + 2) == Some(&q);
    let body = if triple { start + 3 } else { start + 1 };
    let mut i = body;
    while i < b.len() {
        if b[i] == b'\\' {
            if b.get(i + 1) == Some(&b'\n') {
                return None;
            }
            i += 2;
            continue;
        }
        if b[i] == b'\n' && !triple {
            return None;
        }
        if triple {
            if b[i] == q && b.get(i + 1) == Some(&q) && b.get(i + 2) == Some(&q) {
                return Some(Lit {
                    quote: q,
                    triple: true,
                    content_start: body,
                    content_end: i,
                    end: i + 3,
                });
            }
        } else if b[i] == q {
            return Some(Lit {
                quote: q,
                triple: false,
                content_start: body,
                content_end: i,
                end: i + 1,
            });
        }
        i += 1;
    }
    None
}

/// 解码 Ren'Py 字符串转义。未知转义（如 `\[`、`\{`）原样保留，
/// 它们是 Ren'Py 文本标记语法的一部分，不能丢。
fn decode_escapes(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut it = raw.chars();
    while let Some(c) = it.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some('n') => out.push('\n'),
            Some('t') => out.push('\t'),
            Some('r') => out.push('\r'),
            Some('\\') => out.push('\\'),
            Some('"') => out.push('"'),
            Some('\'') => out.push('\''),
            Some(other) => {
                out.push('\\');
                out.push(other);
            }
            None => out.push('\\'),
        }
    }
    out
}

/// 把译文编码回字符串字面量内容：会破坏语法的字符全部转义。
fn encode_literal(value: &str, quote: u8, _triple: bool) -> String {
    let q = quote as char;
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if c == q => {
                out.push('\\');
                out.push(c);
            }
            c => out.push(c),
        }
    }
    out
}

/// 字面量内容是否值得作为翻译 key。纯标识符（变量名/路径）与控制字符不当正文。
fn clean_key(s: &str) -> bool {
    if s.is_empty() || s.trim().is_empty() {
        return false;
    }
    if s.chars().any(|c| {
        let u = c as u32;
        u < 0x20 && !matches!(c, '\t' | '\n' | '\r')
    }) {
        return false;
    }
    // 只挡路径 / 标识符（含分隔符），不能挡 "Hello." / "Yes" 这类普通台词
    if (s.contains('/') || s.contains('\\'))
        && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '/' | '\\' | '.' | ':' | '-'))
    {
        return false;
    }
    if garbled_ratio(s) > 0.25 {
        return false;
    }
    s.chars().any(|c| c.is_alphanumeric())
}

/// 找出一个台词行里的字面量。`line_start..line_end` 是含首尾空白的整行。
fn candidate(text: &str, line_start: usize, line_end: usize) -> Option<(Lit, bool)> {
    let b = text.as_bytes();
    let mut i = line_start;
    while i < line_end && (b[i] == b' ' || b[i] == b'\t') {
        i += 1;
    }
    if i >= line_end || b[i] == b'#' || b[i] == b'$' {
        return None;
    }
    // 可选角色前缀：标识符 + 空白 + 字符串。e "hello" / narrator 'hi'
    if b[i].is_ascii_alphabetic() || b[i] == b'_' {
        let mut j = i;
        while j < line_end && (b[j].is_ascii_alphanumeric() || b[j] == b'_' || b[j] == b'.') {
            j += 1;
        }
        if NON_DIALOGUE.contains(&&text[i..j]) {
            return None;
        }
        let mut k = j;
        while k < line_end && (b[k] == b' ' || b[k] == b'\t') {
            k += 1;
        }
        if k == j || k >= line_end {
            return None;
        }
        i = k;
    }
    if b[i] != b'"' && b[i] != b'\'' {
        return None;
    }
    let lit = parse_lit(text, i)?;
    // 闭合引号之后只接受空白 / 行尾注释 / 菜单选项的 ':'。
    let close_line_end = line_end_at(text, lit.end);
    let tail = &text[lit.end..close_line_end];
    let tail = tail.split('#').next().unwrap_or("").trim();
    if !tail.is_empty() && tail != ":" {
        return None;
    }
    Some((lit, tail == ":"))
}

/// 全文扫描台词字面量。`choice=true` 表示菜单选项。
fn dialogues(text: &str) -> Vec<(Lit, bool)> {
    let mut out = Vec::new();
    let mut block_indent: Option<usize> = None;
    // 三引号台词跨行：跳到闭合行之后再继续按行处理。
    let mut skip_before: usize = 0;
    let mut pos = 0usize;
    while pos < text.len() {
        let end = line_end_at(text, pos);
        if pos < skip_before {
            pos = if end < text.len() { end + 1 } else { text.len() };
            continue;
        }
        let line = &text[pos..end];
        let indent = line.chars().take_while(|c| *c == ' ' || *c == '\t').count();
        let trimmed = line.trim_start_matches([' ', '\t']);

        if let Some(bi) = block_indent {
            if !trimmed.is_empty() && !trimmed.starts_with('#') && indent > bi {
                pos = if end < text.len() { end + 1 } else { text.len() };
                continue;
            }
            block_indent = None;
        }

        if trimmed.starts_with("python:")
            || trimmed.starts_with("python ")
            || trimmed.starts_with("init python")
        {
            block_indent = Some(indent);
        }

        if let Some((lit, is_choice)) = candidate(text, pos, end) {
            if lit.content_end > lit.content_start
                && clean_key(&decode_escapes(&text[lit.content_start..lit.content_end]))
            {
                out.push((lit, is_choice));
                if lit.triple {
                    skip_before = lit.end;
                }
            }
        }
        pos = if end < text.len() { end + 1 } else { text.len() };
    }
    out
}

pub fn extract_items(text: &str, source: &str) -> Vec<TextItem> {
    dialogues(text)
        .into_iter()
        .map(|(lit, is_choice)| {
            let key = decode_escapes(&text[lit.content_start..lit.content_end]);
            TextItem {
                key,
                field: if is_choice { "choice".to_string() } else { "dialogue".to_string() },
                source: source.to_string(),
            }
        })
        .collect()
}

/// 只替换台词字面量内容，脚本其余字节原样保留。返回（新文本，替换次数）。
pub fn apply_to_script(text: &str, table: &BTreeMap<String, String>) -> (String, usize) {
    let mut reps: Vec<(usize, usize, String)> = Vec::new();
    for (lit, _) in dialogues(text) {
        let raw = &text[lit.content_start..lit.content_end];
        let key = decode_escapes(raw);
        if let Some(value) = table.get(&key) {
            reps.push((
                lit.content_start,
                lit.content_end,
                encode_literal(value, lit.quote, lit.triple),
            ));
        }
    }
    if reps.is_empty() {
        return (text.to_string(), 0);
    }
    reps.sort_by_key(|r| std::cmp::Reverse(r.0));
    let mut guard = usize::MAX;
    let mut applied: Vec<(usize, usize, String)> = Vec::new();
    for rep in reps {
        if rep.1 > guard {
            continue; // 区间重叠，跳过靠后的那个
        }
        guard = rep.0;
        applied.push(rep);
    }
    let count = applied.len();
    let mut out = text.to_string();
    for (start, end, value) in applied {
        out.replace_range(start..end, &value);
    }
    (out, count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_narration_and_character_prefix() {
        let src = "label start:\n    \"Narration.\"\n    e \"Hello!\"\n    return\n";
        let items = extract_items(src, "game/script.rpy");
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].key, "Narration.");
        assert_eq!(items[0].field, "dialogue");
        assert_eq!(items[1].key, "Hello!");
        assert_eq!(items[1].source, "game/script.rpy");
    }

    #[test]
    fn skips_comments_trailing_comments_and_code() {
        let src = concat!(
            "# e \"not dialogue\"\n",
            "label start:\n",
            "    e \"Real line\" # 这是注释\n",
            "    $ x = \"variable\"\n",
            "    define e = Character(\"Eileen\")\n",
            "    e \"Hash # inside string\"\n",
        );
        let items = extract_items(src, "x.rpy");
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, vec!["Real line", "Hash # inside string"]);
    }

    #[test]
    fn decodes_escaped_quotes_and_backslashes() {
        let src = "e \"say \\\"hi\\\" and C:\\\\tmp\"\n";
        let items = extract_items(src, "x.rpy");
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].key, "say \"hi\" and C:\\tmp");
    }

    #[test]
    fn menu_choices_use_choice_field() {
        let src = "menu:\n    \"Yes\":\n        jump yes\n    \"No\":\n        jump no\n";
        let items = extract_items(src, "x.rpy");
        assert_eq!(items.len(), 2);
        assert!(items.iter().all(|i| i.field == "choice"));
        assert_eq!(items[0].key, "Yes");
    }

    #[test]
    fn skips_python_block_and_triple_quote_spans_lines() {
        let src = concat!(
            "init python:\n",
            "    text = \"code string\"\n",
            "label start:\n",
            "    e \"\"\"First line\n",
            "second line\"\"\"\n",
            "    e \"After block\"\n",
        );
        let items = extract_items(src, "x.rpy");
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        assert_eq!(keys, vec!["First line\nsecond line", "After block"]);
    }

    #[test]
    fn apply_replaces_dialogue_only_and_escapes_translation() {
        let src = "label start:\n    e \"Hello\" # keep\n    $ x = \"Hello\"\n    \"Hello\"\n";
        let table: BTreeMap<String, String> =
            [("Hello".to_string(), "你好 \"朋友\"\n下一行".to_string())].into_iter().collect();
        let (out, n) = apply_to_script(src, &table);
        assert_eq!(n, 2);
        assert!(out.contains("e \"你好 \\\"朋友\\\"\\n下一行\" # keep"));
        assert!(out.contains("$ x = \"Hello\""));
        assert_eq!(extract_items(&out, "x").len(), 2); // 译文仍是合法台词
    }

    #[test]
    fn bom_roundtrip_and_key_filter() {
        let bytes = [0xEF, 0xBB, 0xBF, b'e', b' ', b'"', b'h', b'i', b'"'];
        let d = decode_source(&bytes);
        assert!(d.bom);
        assert_eq!(encode_source(&d.text, d.bom), bytes);
        assert!(!clean_key("game/script.rpy"));
        assert!(!clean_key("\0bad"));
        assert!(clean_key("....ok...."));
    }
}
