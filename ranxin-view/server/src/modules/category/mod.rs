pub mod handler;
pub mod model;
pub mod service;

use actix_web::web;

/// 注册 /api/categories/* 路由
pub fn routes() -> actix_web::Scope {
    web::scope("/categories")
        .route("", web::get().to(handler::list_categories))
        .route("", web::post().to(handler::create_category))
}
