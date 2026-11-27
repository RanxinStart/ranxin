pub mod handler;
pub mod schema;
pub mod sign;

pub use handler::AgentState;
pub use sign::Verifier;

use std::sync::Arc;

use axum::{http::header, routing::get, Json, Router};
use utoipa::openapi::{
    security::{ApiKey, ApiKeyValue, SecurityScheme},
    server::Server,
};
use utoipa_axum::{router::OpenApiRouter, routes};

/// Agent 能力路由与 OpenAPI 描述。
///
/// 一个能力一条路径：OpenAPI 一个路径只能描述一个操作，带变量的单入口会让
/// 所有 schema 挤成 oneOf，也让网关侧的按能力限流与审计失去抓手。
pub fn routes() -> Router<AgentState> {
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
         身份由 SSH 请求签名确认：x-rx-principal、x-rx-canon、x-rx-sig 三个头必须同时提供，\
         canonical string 为 `v1|POST|<路径与查询串>|<请求体 SHA-256>|<Unix 秒>|<nonce>`，nonce 为 32 位小写十六进制且只能用一次。"
            .into(),
    );
    api.servers = Some(vec![Server::new("https://ranxin.cc")]);

    let components = api.components.get_or_insert_with(Default::default);
    components.add_security_scheme(
        "RxPrincipal",
        SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
            "x-rx-principal",
            "在 Control 登记过的签名者名称，如 ranxin",
        ))),
    );
    components.add_security_scheme(
        "RxCanonical",
        SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
            "x-rx-canon",
            "签名串的 base64：v1|POST|<路径与查询串>|<请求体 SHA-256>|<Unix 秒>|<nonce>",
        ))),
    );
    components.add_security_scheme(
        "RxSignature",
        SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
            "x-rx-sig",
            "ssh-keygen -Y sign -n ranxin-view 输出（base64），对 x-rx-canon 解码后的字符串签名",
        ))),
    );

    let spec = Arc::new(api);
    router.route(
        "/api/agent/openapi.json",
        get(move || {
            let spec = spec.clone();
            // 清单公开可读，但随代码发布变化，不允许中间层缓存。
            async move { ([(header::CACHE_CONTROL, "no-store")], Json(spec)) }
        }),
    )
}
