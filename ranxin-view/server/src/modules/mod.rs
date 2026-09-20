pub mod auth;
pub mod category;
pub mod doc;
pub mod file;
pub mod photo;

use actix_web::{web, HttpResponse};

/// 健康检查端点
async fn health() -> HttpResponse {
    HttpResponse::Ok().json(serde_json::json!({
        "status": "ok",
        "version": env!("CARGO_PKG_VERSION")
    }))
}

/// 聚合所有 API 路由，挂载到 /api 前缀下。
///
/// 各业务域通过 `web::scope()` 嵌套，等效于 axum 的 `nest()`。
pub fn api_routes() -> actix_web::Scope {
    web::scope("/api")
        .route("/health", web::get().to(health))
        .service(auth::routes())
        .service(doc::routes())
        .service(web::scope("/audit-logs").route("", web::get().to(doc::handler::list_audit_logs)))
        .service(category::routes())
        .service(file::routes())
        .service(photo::routes())
}
