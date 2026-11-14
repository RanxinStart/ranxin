use super::{model::MemoryPolicy, service};
use axum::Json;
use std::collections::BTreeMap;

pub async fn list() -> Json<BTreeMap<&'static str, MemoryPolicy>> {
    Json(service::registry())
}
