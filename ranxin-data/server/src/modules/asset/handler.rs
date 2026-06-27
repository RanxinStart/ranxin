use axum::extract::{Path, Query, State};
use axum::Json;

use crate::error::AppResult;
use crate::AppState;

use super::model::*;
use super::service::AssetService;

/// 列出所有资产
pub async fn list_assets(State(state): State<AppState>) -> AppResult<Json<Vec<AssetResponse>>> {
    let assets = AssetService::list(&state.admin_pool).await?;
    Ok(Json(assets))
}

/// 登记资产
pub async fn create_asset(
    State(state): State<AppState>,
    Json(req): Json<CreateAssetRequest>,
) -> AppResult<Json<i32>> {
    let id = AssetService::create(&state.admin_pool, req, &state.config.aes_key).await?;
    Ok(Json(id))
}

/// 获取资产详情
pub async fn get_asset(
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> AppResult<Json<AssetResponse>> {
    let asset = AssetService::get(&state.admin_pool, id).await?;
    Ok(Json(asset))
}

/// 更新资产
pub async fn update_asset(
    State(state): State<AppState>,
    Path(id): Path<i32>,
    Json(req): Json<UpdateAssetRequest>,
) -> AppResult<Json<()>> {
    AssetService::update(&state.admin_pool, id, req, &state.config.aes_key).await?;
    Ok(Json(()))
}

/// 删除资产
pub async fn delete_asset(
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> AppResult<Json<()>> {
    AssetService::delete(&state.admin_pool, id).await?;
    Ok(Json(()))
}

/// 列出业务库的表
pub async fn list_tables(
    State(state): State<AppState>,
    Path(id): Path<i32>,
) -> AppResult<Json<Vec<TableInfo>>> {
    let tables = AssetService::list_tables(&state, id).await?;
    Ok(Json(tables))
}

/// 获取表结构
pub async fn get_table_schema(
    State(state): State<AppState>,
    Path((id, table)): Path<(i32, String)>,
) -> AppResult<Json<Vec<ColumnInfo>>> {
    let columns = AssetService::get_table_schema(&state, id, &table).await?;
    Ok(Json(columns))
}

/// 分页获取表数据
pub async fn get_table_data(
    State(state): State<AppState>,
    Path((id, table)): Path<(i32, String)>,
    Query(query): Query<TableDataQuery>,
) -> AppResult<Json<TableDataResponse>> {
    let data = AssetService::get_table_data(&state, id, &table, query).await?;
    Ok(Json(data))
}
