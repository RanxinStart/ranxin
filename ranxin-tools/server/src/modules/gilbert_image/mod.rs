pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};
use crate::AppState;

/// Gilbert 图片混淆器路由
///
/// 挂载于 `/api/gilbert-images`，管理「时间戳命名保存到 COS」的混淆结果图。
/// 图片混淆/解混淆本身纯前端完成，本模块只负责保存链路与已保存列表。
///
/// # 端点
/// | 方法   | 路径                            | 说明                                |
/// |--------|--------------------------------|-------------------------------------|
/// | GET    | /api/gilbert-images            | 已保存图片列表（时间倒序）             |
/// | POST   | /api/gilbert-images/upload-url | 签发时间戳命名上传预签名 URL（限流+校验）|
/// | POST   | /api/gilbert-images            | 注册保存记录（HEAD COS 权威校验后幂等写入）|
/// | DELETE | /api/gilbert-images/{id}       | 删除保存记录（COS 对象保留）           |
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list).post(handler::register))
        .route("/upload-url", post(handler::generate_upload_url))
        .route("/{id}", axum::routing::delete(handler::delete))
}
