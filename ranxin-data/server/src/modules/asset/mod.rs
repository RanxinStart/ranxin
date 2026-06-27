pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post, put, delete},
    Router,
};
use crate::AppState;

/// 资产管理路由
///
/// 挂载于 `/api/assets`，端点见 `modules::api_routes` 路由索引
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list_assets).post(handler::create_asset))
        .route("/{id}", get(handler::get_asset).put(handler::update_asset).delete(handler::delete_asset))
        .route("/{id}/tables", get(handler::list_tables))
        .route("/{id}/tables/{table}/schema", get(handler::get_table_schema))
        .route("/{id}/tables/{table}/data", get(handler::get_table_data))
}
