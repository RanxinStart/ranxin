pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, put, delete},
    Router,
};
use crate::AppState;

/// 参考图库路由
///
/// 挂载于 `/api/reference-images`，提供长期存储的参考图片 CRUD。
/// 上传链路复用 `/api/uploads` 公共接口，本模块只负责业务记录管理。
///
/// # 端点
/// | 方法   | 路径                  | 说明              |
/// |--------|----------------------|-------------------|
/// | GET    | /api/reference-images | 参考图列表         |
/// | POST   | /api/reference-images | 新增参考图         |
/// | PUT    | /api/reference-images/{id} | 更新参考图（label/sort_order）|
/// | DELETE | /api/reference-images/{id} | 删除参考图         |
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list).post(handler::create))
        .route("/{id}", put(handler::update).delete(handler::delete))
}
