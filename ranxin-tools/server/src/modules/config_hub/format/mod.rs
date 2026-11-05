use serde_json::{Map, Value};
use serde_yaml::Value as YamlValue;

use super::model::{Issue, TreeNode};

pub const EXTENSIONS: [&str; 3] = ["yaml", "yml", "json"];
const MAX_TREE_DEPTH: u32 = 64;
const MAX_TREE_NODES: usize = 20_000;
const PREVIEW_CHARS: usize = 60;

pub fn normalize_extension(raw: &str) -> Option<&'static str> {
    let ext = raw.trim().trim_start_matches('.').to_ascii_lowercase();
    EXTENSIONS.iter().copied().find(|candidate| *candidate == ext)
}

pub fn is_yaml(extension: &str) -> bool {
    matches!(extension, "yaml" | "yml")
}

pub fn content_type(extension: &str) -> &'static str {
    if is_yaml(extension) {
        "application/yaml; charset=utf-8"
    } else {
        "application/json; charset=utf-8"
    }
}

#[derive(Debug)]
pub struct ParsedDocument {
    pub root: Value,
    pub tree: TreeNode,
}

#[derive(Debug)]
pub enum AnalyzeError {
    Syntax(Issue),
    Unsupported(Issue),
}

impl AnalyzeError {
    pub fn into_issue(self) -> Issue {
        match self {
            AnalyzeError::Syntax(issue) | AnalyzeError::Unsupported(issue) => issue,
        }
    }

}

/// 解析源文件并生成结构树。
pub fn analyze(extension: &str, content: &str) -> Result<ParsedDocument, AnalyzeError> {
    let root = if is_yaml(extension) {
        parse_yaml(content)?
    } else {
        parse_json(content)?
    };
    let mut nodes = 0usize;
    let tree = build_tree("document", "", &root, 0, &mut nodes).map_err(AnalyzeError::Unsupported)?;
    Ok(ParsedDocument { root, tree })
}

fn parse_json(content: &str) -> Result<Value, AnalyzeError> {
    serde_json::from_str::<Value>(content).map_err(|err| {
        AnalyzeError::Syntax(
            Issue::error("CFG_SYNTAX_INVALID", format!("JSON 语法错误: {err}"))
                .with_location(Some(err.line() as u32), Some(err.column() as u32)),
        )
    })
}

fn parse_yaml(content: &str) -> Result<Value, AnalyzeError> {
    let parsed: YamlValue = serde_yaml::from_str(content).map_err(|err| {
        let message = err.to_string();
        let line = err.location().map(|loc| loc.line() as u32);
        let column = err.location().map(|loc| loc.column() as u32);
        if message.contains("duplicate") {
            AnalyzeError::Unsupported(
                Issue::error(
                    "CFG_YAML_UNSUPPORTED_STRUCTURE",
                    format!("YAML 重复映射键暂不支持结构化提取: {message}"),
                )
                .with_location(line, column),
            )
        } else {
            AnalyzeError::Syntax(
                Issue::error("CFG_SYNTAX_INVALID", format!("YAML 语法错误: {message}"))
                    .with_location(line, column),
            )
        }
    })?;
    yaml_to_json(&parsed, "$").map_err(|message| {
        AnalyzeError::Unsupported(Issue::error("CFG_YAML_UNSUPPORTED_STRUCTURE", message))
    })
}

fn yaml_to_json(value: &YamlValue, path: &str) -> Result<Value, String> {
    match value {
        YamlValue::Null => Ok(Value::Null),
        YamlValue::Bool(inner) => Ok(Value::Bool(*inner)),
        YamlValue::Number(inner) => {
            if let Some(number) = inner.as_i64().and_then(|n| serde_json::Number::from_i128(n as i128)) {
                Ok(Value::Number(number))
            } else if let Some(number) = inner
                .as_u64()
                .and_then(|n| serde_json::Number::from_u128(n as u128))
            {
                Ok(Value::Number(number))
            } else if let Some(number) = inner.as_f64().and_then(serde_json::Number::from_f64) {
                Ok(Value::Number(number))
            } else {
                Err(format!("{path} 处的数值无法表示为 JSON 数值"))
            }
        }
        YamlValue::String(inner) => Ok(Value::String(inner.clone())),
        YamlValue::Sequence(items) => {
            let mut array = Vec::with_capacity(items.len());
            for (index, item) in items.iter().enumerate() {
                array.push(yaml_to_json(item, &format!("{path}[{index}]"))?);
            }
            Ok(Value::Array(array))
        }
        YamlValue::Mapping(mapping) => {
            let mut object = Map::with_capacity(mapping.len());
            for (key, item) in mapping {
                let Some(key) = key.as_str() else {
                    return Err(format!(
                        "{path} 处存在非字符串映射键，暂不支持结构化提取"
                    ));
                };
                if key == "<<" {
                    return Err(format!("{path} 处使用 << 合并键，暂不支持结构化提取"));
                }
                if object.contains_key(key) {
                    return Err(format!("{path} 处存在重复映射键 `{key}`"));
                }
                let child_path = format!("{path}.{key}");
                object.insert(key.to_string(), yaml_to_json(item, &child_path)?);
            }
            Ok(Value::Object(object))
        }
        YamlValue::Tagged(tagged) => Err(format!(
            "{path} 处使用 YAML 标签 `{}`，暂不支持结构化提取",
            tagged.tag
        )),
    }
}

fn build_tree(
    name: &str,
    pointer: &str,
    value: &Value,
    depth: u32,
    nodes: &mut usize,
) -> Result<TreeNode, Issue> {
    if depth > MAX_TREE_DEPTH {
        return Err(Issue::error(
            "CFG_YAML_UNSUPPORTED_STRUCTURE",
            format!("结构深度超过 {MAX_TREE_DEPTH} 层，暂不支持结构化提取"),
        ));
    }
    *nodes += 1;
    if *nodes > MAX_TREE_NODES {
        return Err(Issue::error(
            "CFG_YAML_UNSUPPORTED_STRUCTURE",
            format!("结构节点超过 {MAX_TREE_NODES} 个，暂不支持结构化提取"),
        ));
    }

    let kind = match value {
        Value::Object(_) => "object",
        Value::Array(_) => "array",
        Value::String(_) => "string",
        Value::Number(_) => "number",
        Value::Bool(_) => "bool",
        Value::Null => "null",
    };
    let preview = match value {
        Value::Object(_) | Value::Array(_) => None,
        Value::Null => Some("null".to_string()),
        Value::Bool(inner) => Some(inner.to_string()),
        Value::Number(inner) => Some(inner.to_string()),
        Value::String(inner) => Some(truncate_preview(inner)),
    };

    let mut children = Vec::new();
    match value {
        Value::Object(object) => {
            for (key, child) in object {
                let child_pointer = format!("{pointer}/{}", escape_pointer_segment(key));
                children.push(build_tree(key, &child_pointer, child, depth + 1, nodes)?);
            }
        }
        Value::Array(array) => {
            for (index, child) in array.iter().enumerate() {
                let child_pointer = format!("{pointer}/{index}");
                children.push(build_tree(
                    &format!("[{index}]"),
                    &child_pointer,
                    child,
                    depth + 1,
                    nodes,
                )?);
            }
        }
        _ => {}
    }

    Ok(TreeNode {
        name: name.to_string(),
        pointer: pointer.to_string(),
        kind: kind.to_string(),
        preview,
        children,
    })
}

fn truncate_preview(value: &str) -> String {
    let mut chars = value.chars();
    let preview: String = chars.by_ref().take(PREVIEW_CHARS).collect();
    if chars.next().is_some() {
        format!("{preview}…")
    } else {
        preview
    }
}

pub fn escape_pointer_segment(segment: &str) -> String {
    segment.replace('~', "~0").replace('/', "~1")
}

fn unescape_pointer_segment(segment: &str) -> Result<String, Issue> {
    let mut output = String::with_capacity(segment.len());
    let mut chars = segment.chars();
    while let Some(ch) = chars.next() {
        if ch == '~' {
            match chars.next() {
                Some('0') => output.push('~'),
                Some('1') => output.push('/'),
                _ => {
                    return Err(Issue::error(
                        "CFG_POINTER_INVALID",
                        "JSON Pointer 含非法转义，~ 后只能是 0 或 1",
                    ));
                }
            }
        } else {
            output.push(ch);
        }
    }
    Ok(output)
}

pub fn parse_pointer(pointer: &str) -> Result<Vec<String>, Issue> {
    if pointer.is_empty() {
        return Err(Issue::error(
            "CFG_POINTER_INVALID",
            "局部输出 Pointer 不能为空；完整文件请使用 null",
        ));
    }
    if !pointer.starts_with('/') {
        return Err(Issue::error(
            "CFG_POINTER_INVALID",
            "JSON Pointer 必须以 / 开头",
        ));
    }
    pointer
        .split('/')
        .skip(1)
        .map(unescape_pointer_segment)
        .collect()
}

struct Selection<'a> {
    value: &'a Value,
    parent_object: Option<&'a Map<String, Value>>,
    key: Option<String>,
}

fn resolve_pointer<'a>(root: &'a Value, segments: &[String]) -> Result<Selection<'a>, Issue> {
    let mut current = root;
    let mut parent_object = None;
    let mut key = None;
    for (index, segment) in segments.iter().enumerate() {
        let is_last = index + 1 == segments.len();
        match current {
            Value::Object(object) => {
                let Some(next) = object.get(segment) else {
                    return Err(Issue::error(
                        "CFG_PATH_NOT_FOUND",
                        format!("路径不存在: /{}", segments.join("/")),
                    ));
                };
                if is_last {
                    parent_object = Some(object);
                    key = Some(segment.clone());
                }
                current = next;
            }
            Value::Array(array) => {
                if segment == "-" || !is_valid_array_index(segment) {
                    return Err(Issue::error(
                        "CFG_POINTER_INVALID",
                        format!("非法数组索引: {segment}"),
                    ));
                }
                let idx: usize = segment.parse().map_err(|_| {
                    Issue::error("CFG_POINTER_INVALID", format!("非法数组索引: {segment}"))
                })?;
                let Some(next) = array.get(idx) else {
                    return Err(Issue::error(
                        "CFG_PATH_NOT_FOUND",
                        format!("数组下标越界: /{}", segments.join("/")),
                    ));
                };
                if is_last {
                    parent_object = None;
                    key = Some(segment.clone());
                }
                current = next;
            }
            _ => {
                return Err(Issue::error(
                    "CFG_PATH_NOT_FOUND",
                    format!("路径不存在: /{}", segments.join("/")),
                ));
            }
        }
    }
    Ok(Selection {
        value: current,
        parent_object,
        key,
    })
}

fn is_valid_array_index(segment: &str) -> bool {
    if segment == "0" {
        return true;
    }
    let bytes = segment.as_bytes();
    !bytes.is_empty() && bytes[0].is_ascii_digit() && bytes[0] != b'0' && bytes.iter().all(u8::is_ascii_digit)
}

/// 取局部字段并序列化为源格式；include_key 仅对映射属性生效。
pub fn select(extension: &str, content: &str, pointer: &str, include_key: bool) -> Result<String, Issue> {
    let parsed = analyze(extension, content).map_err(AnalyzeError::into_issue)?;
    let segments = parse_pointer(pointer)?;
    let selection = resolve_pointer(&parsed.root, &segments)?;
    let key = selection.key.clone();

    if include_key && selection.parent_object.is_none() {
        return Err(Issue::error(
            "CFG_INCLUDE_KEY_INVALID",
            "include_key 只允许用于映射属性，数组元素或根节点不支持",
        ));
    }

    serialize_selection(extension, selection.value, include_key, key.as_deref())
}

pub fn serialize_selection(
    extension: &str,
    value: &Value,
    include_key: bool,
    key: Option<&str>,
) -> Result<String, Issue> {
    let value = if include_key {
        let Some(key) = key else {
            return Err(Issue::error(
                "CFG_INCLUDE_KEY_INVALID",
                "include_key 缺少映射属性名",
            ));
        };
        let mut object = Map::new();
        object.insert(key.to_string(), value.clone());
        Value::Object(object)
    } else {
        value.clone()
    };

    if is_yaml(extension) {
        serde_yaml::to_string(&value).map_err(|err| {
            Issue::error("CFG_SERIALIZE_FAILED", format!("YAML 序列化失败: {err}"))
        })
    } else {
        serde_json::to_string_pretty(&value).map_err(|err| {
            Issue::error("CFG_SERIALIZE_FAILED", format!("JSON 序列化失败: {err}"))
        })
    }
}

/// 最终输出字节：完整输出返回原文，局部输出按格式序列化。
pub fn build_output(
    extension: &str,
    content: &str,
    pointer: Option<&str>,
    include_key: bool,
) -> Result<String, Issue> {
    match pointer {
        None => Ok(content.to_string()),
        Some(pointer) => select(extension, content, pointer, include_key),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const YAML: &str = "dns:\n  enable: true\n  nameserver:\n    - 1.1.1.1\n    - 8.8.8.8\n";

    #[test]
    fn pointer_escaping_roundtrip() {
        assert_eq!(escape_pointer_segment("a/b~c"), "a~1b~0c");
        assert_eq!(
            parse_pointer("/a~1b~0c").unwrap(),
            vec!["a/b~c".to_string()]
        );
    }

    #[test]
    fn rejects_invalid_pointers() {
        assert!(parse_pointer("").is_err());
        assert!(parse_pointer("dns").is_err());
        assert!(parse_pointer("/a~2b").is_err());
        assert!(parse_pointer("/arr/-").is_ok());
        assert!(resolve_pointer(&serde_json::json!({"a": 1}), &["a".into()]).is_ok());
        assert!(resolve_pointer(&serde_json::json!({"a": 1}), &["b".into()]).is_err());
    }

    #[test]
    fn yaml_partial_without_key() {
        let output = select("yaml", YAML, "/dns/nameserver", false).unwrap();
        assert!(output.contains("- 1.1.1.1"));
        assert!(!output.contains("dns:"));
    }

    #[test]
    fn yaml_partial_with_include_key() {
        let output = select("yaml", YAML, "/dns", true).unwrap();
        assert!(output.starts_with("dns:"));
        assert!(output.contains("enable: true"));
    }

    #[test]
    fn include_key_rejects_array_element() {
        let issue = select("yaml", YAML, "/dns/nameserver/0", true).unwrap_err();
        assert_eq!(issue.code, "CFG_INCLUDE_KEY_INVALID");
    }

    #[test]
    fn missing_path_is_reported() {
        let issue = select("yaml", YAML, "/missing", false).unwrap_err();
        assert_eq!(issue.code, "CFG_PATH_NOT_FOUND");
    }

    #[test]
    fn json_full_output_keeps_original() {
        let raw = "{\n  \"a\": 1,\n  \"b\": [1, 2]\n}\n";
        assert_eq!(build_output("json", raw, None, false).unwrap(), raw);
    }

    #[test]
    fn json_partial_output() {
        let raw = r#"{"a":{"b":[1,2]}}"#;
        let output = select("json", raw, "/a/b", false).unwrap();
        assert_eq!(output, "[\n  1,\n  2\n]");
    }

    #[test]
    fn yaml_non_string_keys_are_unsupported() {
        let error = analyze("yaml", "1: a\n").unwrap_err();
        assert!(matches!(error, AnalyzeError::Unsupported(_)));
        assert_eq!(error.into_issue().code, "CFG_YAML_UNSUPPORTED_STRUCTURE");
    }

    #[test]
    fn yaml_merge_key_is_unsupported() {
        let error = analyze("yaml", "base: &b {a: 1}\nx:\n  <<: *b\n").unwrap_err();
        assert!(matches!(error, AnalyzeError::Unsupported(_)));
    }

    #[test]
    fn yaml_syntax_error_has_location() {
        let error = analyze("yaml", "a: [1, 2\n").unwrap_err();
        let issue = error.into_issue();
        assert_eq!(issue.code, "CFG_SYNTAX_INVALID");
        assert!(issue.line.is_some());
    }

    #[test]
    fn json_syntax_error_is_syntax() {
        let error = analyze("json", "{bad").unwrap_err();
        assert_eq!(error.into_issue().code, "CFG_SYNTAX_INVALID");
    }

    #[test]
    fn tree_pointers_are_escaped() {
        let parsed = analyze("json", r#"{"a/b":{"~x":1}}"#).unwrap();
        assert_eq!(parsed.tree.pointer, "");
        assert_eq!(parsed.tree.children[0].pointer, "/a~1b");
        assert_eq!(parsed.tree.children[0].children[0].pointer, "/a~1b/~0x");
    }

    #[test]
    fn empty_yaml_is_valid_null_document() {
        let parsed = analyze("yaml", "").unwrap();
        assert_eq!(parsed.tree.kind, "null");
    }
}
