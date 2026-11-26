pub mod handler;
pub mod schema;
pub mod sign;

pub use handler::CapabilityState;
pub use sign::Verifier;

use std::sync::Arc;

use axum::{routing::get, Json, Router};
use utoipa::openapi::security::{ApiKey, ApiKeyValue, SecurityScheme};
use utoipa_axum::{router::OpenApiRouter, routes};

/// Agent 能力路由与 OpenAPI 描述。
///
/// 一个能力一条路径：OpenAPI 一个路径只能描述一个操作，带变量的单入口会让
/// 所有 schema 挤成 oneOf，也让网关侧的按能力限流与审计失去抓手。
pub fn routes() -> Router<CapabilityState> {
    // 每个能力一条路径，逐个注册：routes! 返回的是单个 MethodRouter，
    // 一次传多个 handler 只会合并到同一条路径上。
    let (router, mut api) = OpenApiRouter::new()
        .routes(routes!(handler::create_document))
        .routes(routes!(handler::list_documents))
        .routes(routes!(handler::search_documents))
        .routes(routes!(handler::read_document))
        .routes(routes!(handler::update_document))
        .routes(routes!(handler::delete_document))
        .routes(routes!(handler::restore_document))
        .routes(routes!(handler::rollback_document))
        .routes(routes!(handler::list_document_versions))
        .routes(routes!(handler::create_photo_upload))
        .routes(routes!(handler::register_photo_diary))
        .routes(routes!(handler::list_photo_diaries))
        .routes(routes!(handler::update_photo_diary))
        .routes(routes!(handler::delete_photo_diary))
        .split_for_parts();

    api.info.title = "Ranxin 博客 Agent API".into();
    api.info.version = env!("CARGO_PKG_VERSION").into();
    api.info.description = Some(
        "博客文档与照片日记的 Agent 能力接口。每个能力一条 POST 路径，请求体为该能力的参数对象。\
         身份由 SSH 请求签名确认：需要同时提供 x-rx-principal、x-rx-canon、x-rx-sig 三个头，\
         canonical string 为 `v1|POST|<路径>|<请求体 SHA-256>|<Unix 秒>`。"
            .into(),
    );
    if let Some(components) = api.components.as_mut() {
        components.add_security_scheme(
            "rxSignature",
            SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::new("x-rx-sig"))),
        );
    }

    let spec = Arc::new(api);
    router.route(
        "/api/agent/openapi.json",
        get(move || {
            let spec = spec.clone();
            async move { Json(spec) }
        }),
    )
}
