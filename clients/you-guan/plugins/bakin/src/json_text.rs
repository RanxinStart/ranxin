//! JSON / 文本资源的取词与精确替换。
//!
//! 无真实样本，按公开结构规范实现，未真机验证。
//!
//! 取词口径沿用 vxace 插件的"白名单优先"哲学：JSON 只认玩家可见字段名，
//! 不做通用遍历（否则编辑器配置、插件参数会被当成正文）。需要兜底时调用方可传
//! `allStrings: true`，让所有字符串叶子都进入结果。文本资源则把每个非空行
//! 当候选正文 —— 这是文件通道最保守也最可预测的处理方式。

use std::collections::BTreeMap;

use serde_json::Value;

/// JSON 字段白名单（大小写不敏感；中文键原样保留在结果里）。
const TEXT_KEYS: &[&str] = &[
    "text", "texts", "bodytext", "message", "messages", "message1", "message2",
    "name", "names", "description", "desc", "caption", "label", "title", "content",
    "dialogue", "memo", "note", "comment", "choice", "choices", "line", "lines",
    "script", "string", "strings", "value", "display", "text1", "text2", "text3",
    "sentence", "article", "statement", "word", "tip", "help", "hint", "summary",
    "detail", "body", "文本", "名字", "名称", "说明", "描述", "对话", "选项", "消息",
    "内容", "标题", "备注",
];

#[derive(Debug, Clone)]
pub struct TextItem {
    /// 原文（同时是翻译表的 key）
    pub key: String,
    /// 0 = JSON 字段字符串，1 = 文本行
    pub code: u32,
    /// JSON 原始键名或 "line"
    pub field: String,
    /// 来源：游戏相对路径
    pub source: String,
}

fn is_text_key(k: &str) -> bool {
    let lower = k.to_ascii_lowercase();
    TEXT_KEYS.contains(&lower.as_str())
}

fn push(out: &mut Vec<TextItem>, s: &str, field: &str, source: &str, code: u32) {
    if s.trim().is_empty() {
        return;
    }
    out.push(TextItem {
        key: s.to_string(),
        code,
        field: field.to_string(),
        source: source.to_string(),
    });
}

/// 递归从 JSON 取值。白名单命中时取字符串或字符串数组，随后仍继续下钻嵌套对象。
pub fn extract_from_json(
    value: &Value,
    source: &str,
    all_strings: bool,
    out: &mut Vec<TextItem>,
) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                match v {
                    Value::String(s) => {
                        if all_strings || is_text_key(k) {
                            push(out, s, k, source, 0);
                        }
                    }
                    Value::Array(a) => {
                        if all_strings || is_text_key(k) {
                            for el in a {
                                if let Value::String(s) = el {
                                    push(out, s, k, source, 0);
                                }
                            }
                        }
                        for el in a {
                            extract_from_json(el, source, all_strings, out);
                        }
                    }
                    _ => extract_from_json(v, source, all_strings, out),
                }
            }
        }
        Value::Array(a) => {
            for el in a {
                extract_from_json(el, source, all_strings, out);
            }
        }
        _ => {}
    }
}

/// 文本资源：每个非空行当一条候选正文。只 trim 用于判空/查表，原文不改写。
pub fn extract_from_text(text: &str, source: &str, out: &mut Vec<TextItem>) {
    for line in text.lines() {
        let trim = line.trim();
        if trim.is_empty() {
            continue;
        }
        push(out, trim, "line", source, 1);
    }
}

/// 在 JSON 值里按"原文精确相等"替换字符串叶子，返回替换次数。
/// 不做子串替换 —— 那会把嵌在配置路径里的同名片段一起改掉。
pub fn apply_to_json(value: &mut Value, table: &BTreeMap<String, String>) -> usize {
    match value {
        Value::String(s) => match table.get(s.as_str()) {
            Some(t) => {
                *s = t.clone();
                1
            }
            None => 0,
        },
        Value::Array(a) => a.iter_mut().map(|x| apply_to_json(x, table)).sum(),
        Value::Object(m) => m.values_mut().map(|x| apply_to_json(x, table)).sum(),
        _ => 0,
    }
}

/// 在文本里按"整行 trim 后精确相等"替换，保留缩进、行尾空白与 CRLF/LF 原样。
/// `had_bom` 为 true 时在开头补回 UTF-8 BOM。
pub fn apply_to_text(
    text: &str,
    table: &BTreeMap<String, String>,
    had_bom: bool,
) -> (String, usize) {
    let mut out = String::new();
    if had_bom {
        out.push('\u{feff}');
    }
    let mut count = 0usize;
    for seg in text.split_inclusive('\n') {
        let (body, eol) = if let Some(b) = seg.strip_suffix("\r\n") {
            (b, "\r\n")
        } else if let Some(b) = seg.strip_suffix('\n') {
            (b, "\n")
        } else {
            (seg, "")
        };
        let trim = body.trim();
        if let Some(t) = table.get(trim) {
            let lead_len = body.len() - body.trim_start().len();
            let tail_len = body.len() - body.trim_end().len();
            out.push_str(&body[..lead_len]);
            out.push_str(t);
            out.push_str(&body[body.len() - tail_len..]);
            count += 1;
        } else {
            out.push_str(body);
        }
        out.push_str(eol);
    }
    (out, count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn table(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect()
    }

    #[test]
    fn extract_json_whitelist_skips_config_keys() {
        let v = json!({
            "text": "こんにちは",
            "choices": ["はい", "いいえ"],
            "buildId": "do-not-translate",
            "nested": { "description": "説明" }
        });
        let mut items = Vec::new();
        extract_from_json(&v, "a.json", false, &mut items);
        let keys: Vec<&str> = items.iter().map(|i| i.key.as_str()).collect();
        // BTreeMap 按键排序：choices < nested < text
        assert_eq!(keys, vec!["はい", "いいえ", "説明", "こんにちは"]);
        assert!(items.iter().all(|i| i.code == 0));
    }

    #[test]
    fn extract_json_all_strings_is_opt_in() {
        let v = json!({ "buildId": "abc", "text": "hi" });
        let mut items = Vec::new();
        extract_from_json(&v, "a.json", false, &mut items);
        assert_eq!(items.len(), 1);
        let mut all = Vec::new();
        extract_from_json(&v, "a.json", true, &mut all);
        assert_eq!(all.len(), 2);
    }

    #[test]
    fn extract_text_lines_trims_for_key() {
        let mut items = Vec::new();
        extract_from_text("  first  \n\nsecond\r\n", "a.txt", &mut items);
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].key, "first");
        assert_eq!(items[1].field, "line");
        assert_eq!(items[1].code, 1);
    }

    #[test]
    fn apply_json_replaces_only_exact_matches() {
        let mut v = json!({ "text": "你好", "path": "x/你好/y", "n": 3 });
        let n = apply_to_json(&mut v, &table(&[("你好", "Bonjour")]));
        assert_eq!(n, 1);
        assert_eq!(v["text"], "Bonjour");
        assert_eq!(v["path"], "x/你好/y");
    }

    #[test]
    fn apply_text_preserves_indent_crlf_and_bom() {
        // decode_text 已剥掉 BOM，传入的是纯文本；had_bom 只决定是否补回
        let (out, n) = apply_to_text(
            "  こんにちは  \r\nnext\r\n",
            &table(&[("こんにちは", "你好")]),
            true,
        );
        assert_eq!(n, 1);
        assert_eq!(out, "\u{feff}  你好  \r\nnext\r\n");
    }
}
