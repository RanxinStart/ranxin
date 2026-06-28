pub mod asset;
pub mod audit;
pub mod auth;
pub mod export;
pub mod guard;
pub mod import;
pub mod query;

use axum::{middleware, routing::get, Router};
use crate::AppState;

/// 中央路由注册中心
///
/// 所有 API 端点统一在此注册，新增模块只需：
/// 1. 在 `modules/` 下创建模块目录（含 mod.rs/handler.rs/service.rs/model.rs）
/// 2. 在上方 `pub mod` 声明
/// 3. 在此函数中 `.nest("/prefix", module::routes())` 注册
///
/// # 路由索引
///
/// ## 系统
/// | 方法 | 路径          | 说明     |
/// |------|--------------|----------|
/// | GET  | /api/health  | 健康检查  |
///
/// ## 资产管理 (/api/assets)
/// | 方法   | 路径                | 说明              |
/// |--------|--------------------|-------------------|
/// | GET    | /api/assets        | 资产列表           |
/// | POST   | /api/assets        | 登记资产           |
/// | GET    | /api/assets/{id}   | 资产详情           |
/// | PUT    | /api/assets/{id}   | 更新资产           |
/// | DELETE | /api/assets/{id}   | 删除资产           |
/// | GET    | /api/assets/{id}/tables | 表列表       |
/// | GET    | /api/assets/{id}/tables/{table}/schema | 表结构 |
/// | GET    | /api/assets/{id}/tables/{table}/data   | 表数据分页 |
///
/// ## SQL 终端 (/api/query)
/// | 方法   | 路径                | 说明              |
/// |--------|--------------------|-------------------|
/// | POST   | /api/query/{asset_id} | 执行 SELECT 查询 |
///
/// ## 导出任务 (/api/exports)
/// | 方法   | 路径                      | 说明              |
/// |--------|--------------------------|-------------------|
/// | POST   | /api/exports             | 创建导出任务       |
/// | GET    | /api/exports             | 任务列表           |
/// | GET    | /api/exports/{id}        | 任务状态           |
/// | GET    | /api/exports/{id}/download | 下载导出文件     |
///
/// ## 导入任务 (/api/imports)
/// | 方法   | 路径                      | 说明              |
/// |--------|--------------------------|-------------------|
/// | POST   | /api/imports/upload      | 分片上传           |
/// | POST   | /api/imports             | 创建导入任务       |
/// | GET    | /api/imports/{id}        | 任务状态           |
///
/// ## 审计日志 (/api/audits)
/// | 方法   | 路径          | 说明         |
/// |--------|--------------|--------------|
/// | GET    | /api/audits  | 审计日志列表   |
pub fn api_routes(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/health", get(|| async { "OK" }))
        .nest("/auth", auth::routes())
        .nest("/assets", asset::routes())
        .nest("/query", query::routes())
        .nest("/exports", export::routes())
        .nest("/imports", import::routes())
        .nest("/audits", audit::routes())
        .layer(middleware::from_fn_with_state(state, auth::middleware::auth_middleware))
}
