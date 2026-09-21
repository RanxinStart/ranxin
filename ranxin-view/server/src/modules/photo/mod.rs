pub mod handler;
pub mod model;
pub mod service;

use actix_web::web;

/// 上传走 base64 JSON（与 /api/upload 一致），本 scope 的 JSON body 上限 10MB，
/// 与三层 nginx 的 client_max_body_size 10m 口径一致
/// （base64 膨胀 4/3：10MB 请求体 ≈ 最大 7.4MB 原图，见 MAX_UPLOAD_BYTES）
const PHOTO_JSON_LIMIT: usize = 10 * 1024 * 1024;

/// 注册 /api/photos/* 路由
///
/// 鉴权策略（统一 middleware，同时支持 JWT 与 X-API-Key）：
/// * GET  /photos            公开（默认仅 active，画廊读取路径）
/// * GET  /photos?all=true   需鉴权（管理端/MCP 全量列表）
/// * POST /photos/upload     需鉴权（服务端代理上传 COS + 入库）
/// * PUT  /photos/{id}       需鉴权（元数据/排序/状态更新）
/// * DELETE /photos/{id}     需鉴权（软删，COS 对象保留）
pub fn routes() -> actix_web::Scope {
    web::scope("/photos")
        .route("", web::get().to(handler::list_photos))
        .route("", web::post().to(handler::register_photo))
        .route("/upload", web::post().to(handler::upload_photo))
        .route("/upload-url", web::post().to(handler::create_upload_url))
        .route("/{id}", web::put().to(handler::update_photo))
        .route("/{id}", web::delete().to(handler::delete_photo))
        .app_data(web::JsonConfig::default().limit(PHOTO_JSON_LIMIT))
}
