use std::collections::{HashMap, HashSet};

use serde_yaml::Value;

use crate::modules::config_hub::model::{
    ImportResult, ImportSnippet, Issue, Layout, RuleItem, Severity, Snippet, SnippetRef,
};
use crate::modules::config_hub::placeholder;

const BUILTIN_POLICIES: &[&str] = &[
    "DIRECT",
    "REJECT",
    "REJECT-DROP",
    "PASS",
    "COMPATIBLE",
    "GLOBAL",
    "Proxy",
    "Auto",
];

/// 已知 Clash 规则类型
fn known_rule_type(rule_type: &str) -> bool {
    matches!(
        rule_type,
        "DOMAIN"
            | "DOMAIN-SUFFIX"
            | "DOMAIN-KEYWORD"
            | "DOMAIN-REGEX"
            | "GEOSITE"
            | "GEOIP"
            | "SRC-GEOIP"
            | "IP-CIDR"
            | "IP-CIDR6"
            | "SRC-IP-CIDR"
            | "SRC-IP-CIDR6"
            | "IP-SUFFIX"
            | "SRC-IP-SUFFIX"
            | "IP-ASN"
            | "SRC-IP-ASN"
            | "PROCESS-NAME"
            | "PROCESS-PATH"
            | "PROCESS-NAME-REGEX"
            | "PROCESS-PATH-REGEX"
            | "DST-PORT"
            | "SRC-PORT"
            | "IN-PORT"
            | "IN-TYPE"
            | "IN-USER"
            | "IN-NAME"
            | "NETWORK"
            | "UID"
            | "AND"
            | "OR"
            | "NOT"
            | "RULE-SET"
            | "SUB-RULE"
            | "MATCH"
            | "FINAL"
    )
}

fn is_logic(rule_type: &str) -> bool {
    matches!(rule_type, "AND" | "OR" | "NOT" | "SUB-RULE" | "MATCH" | "FINAL")
}

fn is_placeholder(value: &str) -> bool {
    value.trim().starts_with("__PH_")
}

fn policy_of<'a>(parts: &'a [&'a str]) -> Option<&'a str> {
    let rule_type = parts.first()?.trim();
    match rule_type {
        "MATCH" | "FINAL" => parts.get(1).copied(),
        "AND" | "OR" | "NOT" | "SUB-RULE" => None,
        _ => parts.get(2).copied(),
    }
}

/// 校验渲染后的配置文本
pub fn validate(text: &str, kind: Option<&str>) -> Vec<Issue> {
    let mut issues = Vec::new();

    if matches!(kind, Some("ruleset")) {
        validate_ruleset(text, &mut issues);
        return issues;
    }

    let (masked, _table) = match placeholder::mask(text) {
        Ok(v) => v,
        Err(message) => {
            issues.push(Issue {
                severity: Severity::Error,
                code: "CLASH_E001",
                message,
                line: None,
            });
            return issues;
        }
    };

    let root: Value = match serde_yaml::from_str(&masked) {
        Ok(value) => value,
        Err(err) => {
            let line = err.location().map(|l| l.line() as u32);
            issues.push(Issue {
                severity: Severity::Error,
                code: "CLASH_E001",
                message: format!("YAML 语法错误：{}", err),
                line,
            });
            return issues;
        }
    };

    let mapping = match root.as_mapping() {
        Some(m) => m,
        None => {
            issues.push(Issue {
                severity: Severity::Error,
                code: "CLASH_E001",
                message: "根节点必须是 YAML 映射".into(),
                line: None,
            });
            return issues;
        }
    };

    // 收集 proxy-groups 与规则
    let mut group_names = HashSet::new();
    let mut group_proxies: HashMap<String, Vec<String>> = HashMap::new();
    if let Some(groups) = mapping.get("proxy-groups").and_then(Value::as_sequence) {
        for group in groups {
            let Some(group_map) = group.as_mapping() else {
                continue;
            };
            let name = group_map
                .get("name")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            if name.is_empty() {
                continue;
            }
            if name.chars().next().map(|c| c.is_ascii()).unwrap_or(true) {
                issues.push(Issue {
                    severity: Severity::Warning,
                    code: "CLASH_W003",
                    message: format!("策略组「{}」缺少 emoji 前缀，可能与常见订阅默认名冲突", name),
                    line: None,
                });
            }
            let proxies = group_map
                .get("proxies")
                .and_then(Value::as_sequence)
                .map(|seq| {
                    seq.iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            group_proxies.insert(name.clone(), proxies);
            group_names.insert(name);
        }
    }

    let providers: HashSet<String> = mapping
        .get("rule-providers")
        .and_then(Value::as_mapping)
        .map(|m| {
            m.keys()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();

    // E004：策略组引用不存在的组 / 循环引用
    for (name, proxies) in &group_proxies {
        for proxy in proxies {
            if is_placeholder(proxy)
                || group_names.contains(proxy)
                || BUILTIN_POLICIES.contains(&proxy.as_str())
            {
                continue;
            }
            issues.push(Issue {
                severity: Severity::Error,
                code: "CLASH_E004",
                message: format!("策略组「{}」引用了不存在的组或代理：{}", name, proxy),
                line: None,
            });
        }
    }
    let mut checked_groups = HashSet::new();
    let mut done = HashSet::new();
    for name in group_names.iter() {
        let mut visiting = HashSet::new();
        if dfs_cycle(name, &group_proxies, &group_names, &mut visiting, &mut done)
            && checked_groups.insert(name.clone())
        {
            issues.push(IssueAt::cycle(name));
        }
    }

    // 规则检查
    let rules: Vec<String> = mapping
        .get("rules")
        .and_then(Value::as_sequence)
        .map(|seq| {
            seq.iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();

    if rules.is_empty() {
        issues.push(Issue {
            severity: Severity::Error,
            code: "CLASH_E006",
            message: "缺少 rules 段或规则为空".into(),
            line: None,
        });
        return issues;
    }

    let mut seen = HashSet::new();
    let mut seen_geoip_cn = false;
    let mut match_indexes = Vec::new();

    for (idx, rule) in rules.iter().enumerate() {
        let parts: Vec<&str> = rule.split(',').map(str::trim).collect();
        if parts.len() < 2 {
            issues.push(IssueAt::at(
                "CLASH_E005",
                format!("规则参数过少：{}", rule),
                idx,
            ));
            continue;
        }
        let rule_type = parts[0];
        if !known_rule_type(rule_type) {
            issues.push(IssueAt::at(
                "CLASH_E005",
                format!("未知规则类型：{}", rule_type),
                idx,
            ));
            continue;
        }

        match rule_type {
            "MATCH" | "FINAL" => {
                match_indexes.push(idx);
                if parts.len() != 2 {
                    issues.push(IssueAt::at(
                        "CLASH_E005",
                        format!("MATCH 规则应为 MATCH,<策略组>：{}", rule),
                        idx,
                    ));
                }
            }
            "AND" | "OR" | "NOT" | "SUB-RULE" => {
                if parts.len() < 3 {
                    issues.push(IssueAt::at(
                        "CLASH_E005",
                        format!("{} 规则参数不足：{}", rule_type, rule),
                        idx,
                    ));
                }
            }
            "RULE-SET" => {
                if parts.len() < 3 {
                    issues.push(IssueAt::at(
                        "CLASH_E005",
                        format!("RULE-SET 规则应为 RULE-SET,<规则集>,<策略组>：{}", rule),
                        idx,
                    ));
                } else if !providers.contains(parts[1]) {
                    issues.push(IssueAt::at(
                        "CLASH_E003",
                        format!("RULE-SET 引用了未登记的 provider：{}", parts[1]),
                        idx,
                    ));
                }
            }
            _ => {
                if parts.len() < 3 {
                    issues.push(IssueAt::at(
                        "CLASH_E005",
                        format!("规则参数个数不对：{}", rule),
                        idx,
                    ));
                }
            }
        }

        if rule_type == "PROCESS-NAME" && seen_geoip_cn {
            issues.push(IssueAt::at(
                "CLASH_W002",
                format!("位于 GEOIP,CN 之后的 PROCESS-NAME 对国内 IP 不生效：{}", rule),
                idx,
            ));
        }
        if rule_type == "GEOIP" && parts.get(1).map(|v| v.eq_ignore_ascii_case("CN")) == Some(true)
        {
            seen_geoip_cn = true;
        }

        if let Some(policy) = policy_of(&parts) {
            if !matches!(rule_type, "AND" | "OR" | "NOT" | "SUB-RULE")
                && !is_placeholder(policy)
                && !BUILTIN_POLICIES.contains(&policy)
                && !group_names.contains(policy)
            {
                issues.push(IssueAt::at(
                    "CLASH_E002",
                    format!("规则引用了不存在的策略组：{}", policy),
                    idx,
                ));
            }
        }

        if !seen.insert(rule.clone()) {
            issues.push(IssueAt::at(
                "CLASH_W001",
                format!("重复规则：{}", rule),
                idx,
            ));
        }
    }

    if match_indexes.is_empty() {
        issues.push(Issue {
            severity: Severity::Error,
            code: "CLASH_E006",
            message: "缺少兜底 MATCH 规则".into(),
            line: None,
        });
    } else if match_indexes.last() != Some(&(rules.len() - 1)) {
        issues.push(IssueAt::at(
            "CLASH_E006",
            "MATCH 规则不在最后，后续规则不会生效".into(),
            *match_indexes.last().unwrap_or(&0),
        ));
    } else if match_indexes.len() > 1 {
        issues.push(IssueAt::at(
            "CLASH_E006",
            "存在多条 MATCH 规则".into(),
            match_indexes[0],
        ));
    }

    issues.push(Issue {
        severity: Severity::Info,
        code: "CLASH_I001",
        message: format!("规则条数：{}", rules.len()),
        line: None,
    });

    issues
}

/// 规则集片段单独校验：每行必须是合法规则，且不含策略组引用
fn validate_ruleset(text: &str, issues: &mut Vec<Issue>) {
    let mut count = 0;
    for (idx, line) in text.lines().enumerate() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') || trimmed == "payload:" {
            continue;
        }
        let Some(rule) = trimmed.strip_prefix("- ") else {
            issues.push(IssueAt::at(
                "CLASH_E005",
                format!("规则集行必须以 `- ` 开头：{}", trimmed),
                idx,
            ));
            continue;
        };
        let rule = rule.trim();
        let parts: Vec<&str> = rule.split(',').map(str::trim).collect();
        if parts.len() < 2 || !known_rule_type(parts[0]) {
            issues.push(IssueAt::at(
                "CLASH_E005",
                format!("规则集包含未知或不完整规则：{}", rule),
                idx,
            ));
            continue;
        }
        if parts[0] == "RULE-SET" || parts[0] == "MATCH" {
            issues.push(IssueAt::at(
                "CLASH_E005",
                format!("规则集不应包含 RULE-SET 或 MATCH：{}", rule),
                idx,
            ));
        }
        count += 1;
    }
    if count == 0 {
        issues.push(Issue {
            severity: Severity::Warning,
            code: "CLASH_W004",
            message: "规则集内容为空".into(),
            line: None,
        });
    }
}

/// 策略组循环引用检测：用 visiting/done 区分“当前路径”与“已确认无环”
fn dfs_cycle(
    node: &str,
    graph: &HashMap<String, Vec<String>>,
    group_names: &HashSet<String>,
    visiting: &mut HashSet<String>,
    done: &mut HashSet<String>,
) -> bool {
    if done.contains(node) {
        return false;
    }
    if !visiting.insert(node.to_string()) {
        return true;
    }
    if let Some(children) = graph.get(node) {
        for child in children {
            if group_names.contains(child)
                && dfs_cycle(child, graph, group_names, visiting, done)
            {
                return true;
            }
        }
    }
    visiting.remove(node);
    done.insert(node.to_string());
    false
}

/// 辅助构造 Issue
struct IssueAt;

impl IssueAt {
    fn at(code: &'static str, message: String, rule_index: usize) -> Issue {
        Issue {
            severity: if code.starts_with("CLASH_W") {
                Severity::Warning
            } else {
                Severity::Error
            },
            code,
            message,
            line: Some((rule_index + 1) as u32),
        }
    }

    fn cycle(name: &str) -> Issue {
        Issue {
            severity: Severity::Error,
            code: "CLASH_E004",
            message: format!("策略组存在循环引用：{}", name),
            line: None,
        }
    }
}

/// 渲染配置文本
pub fn render(
    layout: &Layout,
    snippets: &HashMap<String, Snippet>,
    variables: &HashMap<String, String>,
    provider_urls: &HashMap<String, String>,
) -> Result<String, String> {
    let mut out = String::new();

    if let Some(reference) = &layout.header {
        let snippet = snippet_by_name(snippets, &reference.snippet)?;
        out.push_str(&apply_variables(&snippet.content, variables)?);
        ensure_newline(&mut out);
    }

    if let Some(reference) = &layout.dns {
        let snippet = snippet_by_name(snippets, &reference.snippet)?;
        out.push_str(&apply_variables(&snippet.content, variables)?);
        ensure_newline(&mut out);
    }

    if !layout.groups.is_empty() {
        out.push_str("proxy-groups:\n");
        for reference in &layout.groups {
            let snippet = snippet_by_name(snippets, &reference.snippet)?;
            let content = apply_variables(&snippet.content, variables)?;
            out.push_str(content.trim_start_matches('\n'));
            ensure_newline(&mut out);
        }
    }

    if !layout.providers.is_empty() {
        out.push_str("rule-providers:\n");
        for name in &layout.providers {
            if !snippets.contains_key(name) {
                return Err(format!("provider 引用了不存在的规则集片段：{}", name));
            }
            let url = provider_urls
                .get(name)
                .ok_or_else(|| format!("规则集 {} 缺少可用 token", name))?;
            out.push_str(&format!(
                "  {}:\n    type: http\n    behavior: classical\n    format: yaml\n    url: {}\n    path: ./ruleset/{}.yaml\n    interval: 3600\n",
                name, url, name
            ));
        }
    }

    if !layout.rules.is_empty() {
        out.push_str("rules:\n");
        for item in &layout.rules {
            match item {
                RuleItem::Line { line } => {
                    out.push_str(&format!(
                        "  - {}\n",
                        apply_variables(line.trim(), variables)?
                    ));
                }
                RuleItem::Ruleset { ruleset, policy } => {
                    out.push_str(&format!("  - RULE-SET,{},{}\n", ruleset, policy));
                }
            }
        }
    }

    while out.ends_with("\n\n") {
        out.pop();
    }
    if !out.ends_with('\n') {
        out.push('\n');
    }
    Ok(out)
}

fn snippet_by_name<'a>(
    snippets: &'a HashMap<String, Snippet>,
    name: &str,
) -> Result<&'a Snippet, String> {
    snippets
        .get(name)
        .ok_or_else(|| format!("引用了不存在的片段：{}", name))
}

fn ensure_newline(out: &mut String) {
    if !out.ends_with('\n') {
        out.push('\n');
    }
}

/// `${var}` 渲染期替换；未定义变量报错
fn apply_variables(text: &str, variables: &HashMap<String, String>) -> Result<String, String> {
    let mut out = String::with_capacity(text.len());
    let mut index = 0usize;
    while index < text.len() {
        let rest = &text[index..];
        if let Some(after) = rest.strip_prefix("${") {
            if let Some(end) = after.find('}') {
                let name = &after[..end];
                let value = variables
                    .get(name)
                    .ok_or_else(|| format!("未定义的变量：${{{}}}", name))?;
                out.push_str(value);
                index += 2 + end + 1;
                continue;
            }
            return Err(format!("未闭合的变量标记（位置 {}）", index));
        }
        let ch = rest.chars().next().expect("index 小于文本长度");
        out.push(ch);
        index += ch.len_utf8();
    }
    Ok(out)
}

/// 导入完整 Clash 模板，返回拆分建议
pub fn import(text: &str) -> Result<ImportResult, String> {
    let sections = split_top_level_sections(text);
    let mut snippets = Vec::new();
    let mut layout = Layout::default();
    let mut warnings = Vec::new();

    if let Some(section) = sections.iter().find(|s| s.key == "dns") {
        let name = "imported-dns".to_string();
        snippets.push(ImportSnippet {
            kind: "dns".into(),
            suggested_name: name.clone(),
            content: section.content.trim_end().to_string(),
        });
        layout.dns = Some(SnippetRef { snippet: name });
    } else {
        warnings.push("未找到 dns 段".into());
    }

    if let Some(section) = sections.iter().find(|s| s.key == "proxy-groups") {
        let body = section_body(&section.content);
        if !body.trim().is_empty() {
            let name = "imported-groups".to_string();
            snippets.push(ImportSnippet {
                kind: "groups".into(),
                suggested_name: name.clone(),
                content: body,
            });
            layout.groups.push(SnippetRef { snippet: name });
        }
    } else {
        warnings.push("未找到 proxy-groups 段".into());
    }

    if let Some(section) = sections.iter().find(|s| s.key == "rules") {
        let rules = section_body(&section.content)
            .lines()
            .map(str::trim)
            .filter(|line| line.starts_with("- "))
            .map(|line| line.trim_start_matches("- ").trim().to_string())
            .filter(|line| !line.is_empty())
            .collect::<Vec<_>>();

        let mut index = 0usize;
        let mut rule_no = 0usize;
        while index < rules.len() {
            let rule = &rules[index];
            if let Some((rule_type, payload, policy)) = splittable_rule(rule) {
                let mut end = index + 1;
                while end < rules.len() {
                    match splittable_rule(&rules[end]) {
                        Some((t, _, p)) if t == rule_type && p == policy => end += 1,
                        _ => break,
                    }
                }
                if end - index >= 2 {
                    rule_no += 1;
                    let name = format!(
                        "imported-{}-{}-{}",
                        rule_type.to_ascii_lowercase(),
                        slug(&policy),
                        rule_no
                    );
                    let mut content = String::from("payload:\n");
                    for item in &rules[index..end] {
                        if let Some((_, p, _)) = splittable_rule(item) {
                            content.push_str(&format!("  - {}\n", p));
                        }
                    }
                    snippets.push(ImportSnippet {
                        kind: "ruleset".into(),
                        suggested_name: name.clone(),
                        content,
                    });
                    layout.providers.push(name.clone());
                    layout.rules.push(RuleItem::Ruleset {
                        ruleset: name,
                        policy: policy.clone(),
                    });
                    index = end;
                    continue;
                }
                let _ = payload;
            }
            layout.rules.push(RuleItem::Line {
                line: rule.clone(),
            });
            index += 1;
        }
    } else {
        warnings.push("未找到 rules 段".into());
    }

    for finding in super::sensitive_findings(text) {
        warnings.push(finding);
    }
    if text.len() > 512 * 1024 {
        warnings.push("输入超过 512 KB 限制".into());
    }

    Ok(ImportResult {
        snippets,
        layout: serde_json::to_value(layout).map_err(|e| e.to_string())?,
        warnings,
    })
}

/// 可拆分为规则集的规则：恰好 3 段且非逻辑/MATCH/RULE-SET
fn splittable_rule(rule: &str) -> Option<(String, String, String)> {
    let parts: Vec<&str> = rule.split(',').map(str::trim).collect();
    if parts.len() != 3 {
        return None;
    }
    let rule_type = parts[0];
    if is_logic(rule_type) || rule_type == "RULE-SET" || !known_rule_type(rule_type) {
        return None;
    }
    Some((
        rule_type.to_string(),
        format!("{},{}", parts[0], parts[1]),
        parts[2].to_string(),
    ))
}

fn slug(value: &str) -> String {
    let slug = value
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect::<String>()
        .to_ascii_lowercase();
    if slug.is_empty() {
        "rules".into()
    } else {
        slug
    }
}

struct Section {
    key: String,
    content: String,
}

fn split_top_level_sections(text: &str) -> Vec<Section> {
    let mut sections = Vec::new();
    let mut current: Option<Section> = None;

    for line in text.lines() {
        let is_top_level = !line.is_empty()
            && !line.starts_with(' ')
            && !line.starts_with('\t')
            && !line.starts_with('#')
            && line.contains(':');
        if is_top_level {
            if let Some(section) = current.take() {
                sections.push(section);
            }
            let key = line.split(':').next().unwrap_or("").trim().to_string();
            current = Some(Section {
                key,
                content: format!("{}\n", line),
            });
        } else if let Some(section) = current.as_mut() {
            section.content.push_str(line);
            section.content.push('\n');
        }
    }
    if let Some(section) = current {
        sections.push(section);
    }
    sections
}

fn section_body(content: &str) -> String {
    let mut lines = content.lines();
    lines.next();
    lines.collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::config_hub::model::Snippet;

    fn snippet(name: &str, kind: &str, content: &str) -> Snippet {
        Snippet {
            id: 1,
            kind: kind.into(),
            name: name.into(),
            description: String::new(),
            content: content.into(),
            tags: vec![],
            created_at: chrono::Utc::now(),
            updated_at: chrono::Utc::now(),
        }
    }

    #[test]
    fn renders_sections_in_expected_order() {
        let mut snippets = HashMap::new();
        snippets.insert(
            "header".to_string(),
            snippet("header", "raw", "# header\n"),
        );
        snippets.insert(
            "dns".to_string(),
            snippet("dns", "dns", "dns:\n  enable: true\n"),
        );
        snippets.insert(
            "groups".to_string(),
            snippet(
                "groups",
                "groups",
                "  - name: \"🚀 节点选择\"\n    type: select\n    proxies:\n      - DIRECT\n",
            ),
        );
        snippets.insert(
            "claude".to_string(),
            snippet("claude", "ruleset", "payload:\n  - DOMAIN-SUFFIX,claude.ai\n"),
        );
        let mut urls = HashMap::new();
        urls.insert(
            "claude".to_string(),
            "https://example.com/cfg/r/token.yaml".to_string(),
        );
        let layout = Layout {
            header: Some(SnippetRef {
                snippet: "header".into(),
            }),
            dns: Some(SnippetRef {
                snippet: "dns".into(),
            }),
            groups: vec![SnippetRef {
                snippet: "groups".into(),
            }],
            providers: vec!["claude".into()],
            rules: vec![
                RuleItem::Ruleset {
                    ruleset: "claude".into(),
                    policy: "🚀 节点选择".into(),
                },
                RuleItem::Line {
                    line: "MATCH,DIRECT".into(),
                },
            ],
        };
        let rendered = render(&layout, &snippets, &HashMap::new(), &urls).unwrap();
        let header_pos = rendered.find("# header").unwrap();
        let dns_pos = rendered.find("dns:").unwrap();
        let group_pos = rendered.find("proxy-groups:").unwrap();
        let provider_pos = rendered.find("rule-providers:").unwrap();
        let rules_pos = rendered.find("rules:").unwrap();
        assert!(header_pos < dns_pos);
        assert!(dns_pos < group_pos);
        assert!(group_pos < provider_pos);
        assert!(provider_pos < rules_pos);
        assert!(rendered.contains("RULE-SET,claude,🚀 节点选择"));
    }

    #[test]
    fn validation_flags_missing_match_and_unknown_policy() {
        let text = "proxy-groups:\n  - name: \"🚀 节点选择\"\n    type: select\n    proxies:\n      - DIRECT\nrules:\n  - DOMAIN-SUFFIX,claude.ai,NOPE\n";
        let issues = validate(text, None);
        assert!(issues.iter().any(|i| i.code == "CLASH_E002"));
        assert!(issues.iter().any(|i| i.code == "CLASH_E006"));
    }

    #[test]
    fn validation_accepts_masked_placeholders() {
        let text = "proxies: {{proxies}}\nproxy-groups:\n  - name: \"🚀 节点选择\"\n    type: select\n    proxies: [\"__PH_0__\"]\nrules:\n  - MATCH,DIRECT\n";
        let issues = validate(text, None);
        assert!(!issues.iter().any(|i| i.severity == Severity::Error));
    }

    #[test]
    fn import_splits_consecutive_rules() {
        let text = "dns:\n  enable: true\nproxy-groups:\n  - name: \"🚀 节点选择\"\n    type: select\n    proxies: [DIRECT]\nrules:\n  - DOMAIN-SUFFIX,claude.ai,🚀 节点选择\n  - DOMAIN-SUFFIX,openai.com,🚀 节点选择\n  - MATCH,DIRECT\n";
        let result = import(text).unwrap();
        assert_eq!(result.snippets.iter().filter(|s| s.kind == "ruleset").count(), 1);
    }
}
