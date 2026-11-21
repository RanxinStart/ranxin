use axum::{extract::State, Extension, Json};
use serde::{Deserialize, Serialize};

use super::service;
use crate::{
    error::Result,
    modules::auth::{middleware::require_publisher, model::User},
    state::AppState,
};

#[derive(Deserialize, Serialize)]
pub struct Settings {
    auto_publish: bool,
}

pub async fn get(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
) -> Result<Json<Settings>> {
    require_publisher(&user)?;
    Ok(Json(Settings {
        auto_publish: service::auto_publish_enabled(&state).await?,
    }))
}

pub async fn update(
    State(state): State<AppState>,
    Extension(user): Extension<User>,
    Json(settings): Json<Settings>,
) -> Result<Json<Settings>> {
    require_publisher(&user)?;
    service::set_auto_publish(&state, user.user_id, settings.auto_publish).await?;
    Ok(Json(settings))
}
