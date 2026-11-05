/// 客户端占位符遮罩。
///
/// Clash 客户端模板中的 `{{proxies}}`、`{{proxies:香港}}` 不是合法 YAML 标量，
/// 直接解析会失败。遮罩把每个占位符替换为不含特殊字符的 `__PH_n__` 记号，
/// 校验在遮罩文本上进行；渲染输出永远使用原文。
pub fn mask(text: &str) -> Result<(String, Vec<String>), String> {
    let mut out = String::with_capacity(text.len());
    let mut table = Vec::new();
    let mut index = 0usize;

    while index < text.len() {
        let rest = &text[index..];
        if let Some(after_open) = rest.strip_prefix("{{") {
            if let Some(end) = after_open.find("}}") {
                let placeholder = format!("{{{{{}}}}}", &after_open[..end]);
                out.push_str(&format!("__PH_{}__", table.len()));
                table.push(placeholder);
                index += 2 + end + 2;
                continue;
            }
            return Err(format!("未闭合的客户端占位符（位置 {}）", index));
        }

        let ch = rest.chars().next().expect("index 小于文本长度");
        out.push(ch);
        index += ch.len_utf8();
    }

    Ok((out, table))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn masks_placeholders_in_multiple_positions() {
        let text = "proxies: {{proxies}}\ngroups: [\"{{proxies:香港}}\"]\n- MATCH,{{proxies:auto}}";
        let (masked, table) = mask(text).unwrap();
        assert_eq!(table.len(), 3);
        assert!(!masked.contains("{{"));
    }

    #[test]
    fn rejects_unclosed_placeholder() {
        let err = mask("proxies: {{proxies").unwrap_err();
        assert!(err.contains("未闭合"));
    }
}
