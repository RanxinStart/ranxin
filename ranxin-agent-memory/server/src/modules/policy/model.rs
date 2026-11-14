use serde::Serialize;

#[derive(Clone, Copy, Debug, Serialize)]
pub struct DecayConfig {
    pub half_life_days: u32,
    pub enabled: bool,
}

#[derive(Clone, Copy, Debug, Serialize)]
pub struct MemoryPolicy {
    pub memory_kind: &'static str,
    pub retrieval_priority: u32,
    pub decay: Option<DecayConfig>,
    pub system_inject: bool,
    pub rerank_boost: f64,
    pub semantic_searchable: bool,
    pub description: &'static str,
}
