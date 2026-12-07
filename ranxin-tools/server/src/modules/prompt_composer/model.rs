use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

pub const DEFAULT_WORKSPACE_SLUG: &str = "default";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneValuePayload {
    pub id: Uuid,
    pub name: String,
    #[serde(default)]
    pub desc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneCategoryPayload {
    pub id: Uuid,
    pub name: String,
    #[serde(default)]
    pub order: i32,
    #[serde(default)]
    pub values: Vec<SceneValuePayload>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneNodeInstancePayload {
    pub id: Uuid,
    pub category_id: Uuid,
    pub value_id: Uuid,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneComposerStatePayload {
    #[serde(default)]
    pub categories: Vec<SceneCategoryPayload>,
    #[serde(default)]
    pub slots: std::collections::HashMap<String, String>,
    #[serde(default)]
    pub instances: Vec<SceneNodeInstancePayload>,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneGraphPositionPayload {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneGraphLinkPayload {
    pub from: Uuid,
    pub to: Uuid,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneEffectInstancePayload {
    pub id: Uuid,
    pub kind: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneGraphStatePayload {
    #[serde(default)]
    pub positions: std::collections::HashMap<Uuid, SceneGraphPositionPayload>,
    #[serde(default)]
    pub links: Vec<SceneGraphLinkPayload>,
    #[serde(default)]
    pub effects: Vec<SceneEffectInstancePayload>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneTemplatePayload {
    pub id: Uuid,
    pub name: String,
    pub saved_at: DateTime<Utc>,
    pub state: SceneComposerStatePayload,
    pub graph: SceneGraphStatePayload,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ComposerWorkspacePayload {
    #[serde(default = "default_role_state")]
    pub role: Value,
    #[serde(default)]
    pub scene: SceneComposerStatePayload,
    #[serde(default)]
    pub graph: SceneGraphStatePayload,
    #[serde(default)]
    pub templates: Vec<SceneTemplatePayload>,
}

fn default_role_state() -> Value {
    serde_json::json!({})
}
