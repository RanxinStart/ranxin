pub mod clash;

use serde::Serialize;

use super::model::{ImportResult, Issue, Layout, Snippet};

#[derive(Debug, Serialize)]
pub struct FormatInfo {
    pub id: &'static str,
    pub capabilities: Vec<&'static str>,
}

/// 可用格式注册表。新增格式时在此追加并实现对应模块。
pub fn formats() -> Vec<FormatInfo> {
    vec![FormatInfo {
        id: "clash",
        capabilities: vec!["validate", "render", "import"],
    }]
}

/// 按格式校验文本。
pub fn validate(format: &str, text: &str, kind: Option<&str>) -> Vec<Issue> {
    match format {
        "clash" => clash::validate(text, kind),
        other => vec![Issue {
            severity: super::model::Severity::Error,
            code: "FMT_E001",
            message: format!("不支持的格式：{}", other),
            line: None,
        }],
    }
}

/// 按格式渲染配置。
pub fn render(
    format: &str,
    layout: &Layout,
    snippets: &std::collections::HashMap<String, Snippet>,
    variables: &std::collections::HashMap<String, String>,
    provider_urls: &std::collections::HashMap<String, String>,
) -> Result<String, String> {
    match format {
        "clash" => clash::render(layout, snippets, variables, provider_urls),
        other => Err(format!("不支持的格式：{}", other)),
    }
}

/// 按格式导入，返回拆分建议。
pub fn import(format: &str, text: &str) -> Result<ImportResult, String> {
    match format {
        "clash" => clash::import(text),
        other => Err(format!("不支持的格式：{}", other)),
    }
}

/// 敏感字段检测（订阅链接、节点凭证等）。
pub fn sensitive_findings(text: &str) -> Vec<String> {
    let mut findings = Vec::new();
    for (i, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("password:")
            || lower.starts_with("uuid:")
            || lower.contains("password:")
            || lower.contains("uuid:")
            || lower.contains("ss://")
            || lower.contains("vmess://")
            || lower.contains("trojan://")
            || lower.contains("subscription")
        {
            findings.push(format!("第 {} 行疑似包含敏感字段：{}", i + 1, trimmed));
        }
    }
    findings
}
