use super::model::{DecayConfig, MemoryPolicy};
use std::collections::BTreeMap;

pub const POLICIES: [MemoryPolicy; 6] = [
    MemoryPolicy {
        memory_kind: "user_fact",
        retrieval_priority: 60,
        decay: None,
        system_inject: false,
        rerank_boost: 1.0,
        semantic_searchable: true,
        description: "长期用户事实（技术栈、习惯、身份）",
    },
    MemoryPolicy {
        memory_kind: "user_raw",
        retrieval_priority: 20,
        decay: None,
        system_inject: false,
        rerank_boost: 0.5,
        semantic_searchable: true,
        description: "未提炼原始片段，低优先级",
    },
    MemoryPolicy {
        memory_kind: "project_chunk",
        retrieval_priority: 50,
        decay: None,
        system_inject: false,
        rerank_boost: 1.0,
        semantic_searchable: true,
        description: "项目文档块",
    },
    MemoryPolicy {
        memory_kind: "design_philosophy",
        retrieval_priority: 100,
        decay: None,
        system_inject: true,
        rerank_boost: 2.0,
        semantic_searchable: true,
        description: "整体设计理念（宪法级）",
    },
    MemoryPolicy {
        memory_kind: "architecture_decision",
        retrieval_priority: 80,
        decay: None,
        system_inject: false,
        rerank_boost: 1.5,
        semantic_searchable: true,
        description: "架构决策记录（类似 ADR）",
    },
    MemoryPolicy {
        memory_kind: "episodic_memory",
        retrieval_priority: 15,
        decay: Some(DecayConfig {
            half_life_days: 7,
            enabled: true,
        }),
        system_inject: false,
        rerank_boost: 0.3,
        semantic_searchable: true,
        description: "短期工作上下文，自动衰减",
    },
];

pub fn registry() -> BTreeMap<&'static str, MemoryPolicy> {
    POLICIES.iter().map(|p| (p.memory_kind, *p)).collect()
}

pub fn searchable_kinds() -> Vec<String> {
    POLICIES
        .iter()
        .filter(|p| p.semantic_searchable)
        .map(|p| p.memory_kind.to_owned())
        .collect()
}

pub fn injectable_kinds() -> Vec<String> {
    POLICIES
        .iter()
        .filter(|p| p.system_inject)
        .map(|p| p.memory_kind.to_owned())
        .collect()
}

pub fn score_sql() -> String {
    let cases = |value: fn(&MemoryPolicy) -> String, fallback: &str| {
        format!(
            "CASE {} ELSE {fallback} END",
            POLICIES
                .iter()
                .map(|p| format!("WHEN memory_kind = '{}' THEN {}", p.memory_kind, value(p)))
                .collect::<Vec<_>>()
                .join(" ")
        )
    };
    let priority = cases(|p| p.retrieval_priority.to_string(), "50");
    let boost = cases(|p| p.rerank_boost.to_string(), "1.0");
    let decay = cases(
        |p| match p.decay {
            Some(d) if d.enabled => format!(
                "POWER(2.0, -EXTRACT(EPOCH FROM (NOW() - created_at))/(86400.0 * {}))",
                d.half_life_days
            ),
            _ => "1.0".to_owned(),
        },
        "1.0",
    );
    format!("({priority} / 100.0) * {boost} * {decay}")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn policy_contract_and_injection_are_preserved() {
        assert_eq!(registry().len(), 6);
        assert_eq!(searchable_kinds().len(), 6);
        assert_eq!(injectable_kinds(), vec!["design_philosophy"]);
        let episodic = registry()["episodic_memory"];
        assert_eq!(episodic.decay.unwrap().half_life_days, 7);
        assert_eq!(episodic.rerank_boost, 0.3);
        assert_eq!(registry()["design_philosophy"].retrieval_priority, 100);
        assert!(score_sql().contains("86400.0 * 7"));
        assert!(score_sql().contains(" / 100.0"));
    }
}
