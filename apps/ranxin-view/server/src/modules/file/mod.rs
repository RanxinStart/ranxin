pub mod handler;
pub mod model;
pub mod service;

use actix_web::web;

/// 注册文件相关路由：/api/files/* + /api/upload + /api/export/*
pub fn routes() -> actix_web::Scope {
    web::scope("")
        .service(
            web::scope("/files")
                .route("/{tail:.*}", web::get().to(handler::serve_file))
                .route("/{tail:.*}", web::head().to(handler::head_file)),
        )
        .service(
            web::scope("/upload")
                .route("", web::post().to(handler::upload_file)),
        )
        .service(
            web::scope("/export")
                .route("/docs", web::get().to(handler::export_docs_zip)),
        )
}
