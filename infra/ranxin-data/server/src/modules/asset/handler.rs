use axum::extract::{Extension, Path, Query, State};
use axum::http::HeaderMap;
use axum::Json;

use crate::error::AppResult;
use crate::modules::auth::model::AuthUser;
use crate::modules::auth::service::client_ip;
use crate::AppState;

use super::model::*;
use super::service::AssetService;

/// 列出所有资产
pub async fn list_assets(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
) -> AppResult<Json<Vec<AssetResponse>>> {
    let assets = AssetService::list(&state.admin_pool, &user.username).await?;
    Ok(Json(assets))
}

/// 登记资产
pub async fn create_asset(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Json(req): Json<CreateAssetRequest>,
) -> AppResult<Json<i32>> {
    let id = AssetService::create(
        &state,
        req,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(id))
}

/// 获取资产详情
pub async fn get_asset(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    Path(id): Path<i32>,
) -> AppResult<Json<AssetResponse>> {
    let asset = AssetService::get(&state.admin_pool, id, &user.username).await?;
    Ok(Json(asset))
}

/// 更新资产
pub async fn update_asset(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path(id): Path<i32>,
    Json(req): Json<UpdateAssetRequest>,
) -> AppResult<Json<()>> {
    AssetService::update(
        &state,
        id,
        req,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(()))
}

/// 删除资产
pub async fn delete_asset(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path(id): Path<i32>,
) -> AppResult<Json<()>> {
    AssetService::delete(
        &state,
        id,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(()))
}

/// 列出业务库的表
pub async fn list_tables(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path(id): Path<i32>,
) -> AppResult<Json<Vec<TableInfo>>> {
    let tables = AssetService::list_tables(
        &state,
        id,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(tables))
}

/// 获取表结构
pub async fn get_table_schema(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path((id, table)): Path<(i32, String)>,
) -> AppResult<Json<Vec<ColumnInfo>>> {
    let columns = AssetService::get_table_schema(
        &state,
        id,
        &table,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(columns))
}

/// 分页获取表数据
pub async fn get_table_data(
    State(state): State<AppState>,
    Extension(user): Extension<AuthUser>,
    headers: HeaderMap,
    Path((id, table)): Path<(i32, String)>,
    Query(query): Query<TableDataQuery>,
) -> AppResult<Json<TableDataResponse>> {
    let data = AssetService::get_table_data(
        &state,
        id,
        &table,
        query,
        &user.username,
        &client_ip(&headers),
    )
    .await?;
    Ok(Json(data))
}
