pub mod handler;
pub mod model;
pub mod scanner;
pub mod service;

use actix_web::web;

/// 注册 /api/docs/* 路由
pub fn routes() -> actix_web::Scope {
    web::scope("/docs")
        .route("", web::get().to(handler::list_docs))
        .route("", web::post().to(handler::create_doc))
        .route("/{slug:.*}/raw", web::get().to(handler::get_doc_raw))
        .route("/{slug:.*}", web::get().to(handler::get_doc))
        .route("/{slug:.*}", web::put().to(handler::update_doc))
        .route("/{slug:.*}", web::delete().to(handler::delete_doc))
}
