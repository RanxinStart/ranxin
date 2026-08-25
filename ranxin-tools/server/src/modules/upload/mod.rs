pub mod handler;
pub mod limiter;
pub mod model;
pub mod service;

use axum::{
    routing::post,
    Router,
};
use crate::AppState;

/// 公共上传路由
///
/// 挂载于 `/api/uploads`，提供跨模块统一的图片上传接口（带去重）。
/// 所有需要图片上传的模块都应调用此接口，而非各自实现 upload-url 端点。
///
/// # 端点
/// | 方法 | 路径                 | 说明                              |
/// |------|---------------------|-----------------------------------|
/// | POST | /api/uploads/image  | 生成预签名 URL（先查重，命中则复用） |
/// | POST | /api/uploads/confirm| 确认上传成功，写入全局注册表        |
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/image", post(handler::generate_upload_url))
        .route("/confirm", post(handler::confirm_upload))
}
