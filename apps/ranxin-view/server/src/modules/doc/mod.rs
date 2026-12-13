pub mod handler;
pub mod model;
pub mod scanner;
pub mod service;

use actix_web::web;

/// 注册 /api/docs/* 路由
pub fn routes() -> actix_web::Scope {
    // 固定路径（recycle-bin / batch）必须在 {slug:.*} 通配之前注册，避免被通配吞掉
    web::scope("/docs")
        .route("", web::get().to(handler::list_docs))
        .route("", web::post().to(handler::create_doc))
        .route("/recycle-bin", web::get().to(handler::list_deleted_docs))
        .route("/batch/purge", web::post().to(handler::batch_purge_docs))
        .route("/{slug:.*}/raw", web::get().to(handler::get_doc_raw))
        .route("/{slug:.*}/restore", web::put().to(handler::restore_doc))
        .route("/{slug:.*}/purge", web::delete().to(handler::purge_doc))
        .route("/{slug:.*}/deleted", web::get().to(handler::get_deleted_doc))
        .route("/{slug:.*}/versions/{version}", web::get().to(handler::get_version))
        .route("/{slug:.*}/versions", web::get().to(handler::list_versions))
        .route("/{slug:.*}/rollback", web::post().to(handler::rollback))
        .route("/{slug:.*}", web::get().to(handler::get_doc))
        .route("/{slug:.*}", web::put().to(handler::update_doc))
        .route("/{slug:.*}", web::delete().to(handler::delete_doc))
}
