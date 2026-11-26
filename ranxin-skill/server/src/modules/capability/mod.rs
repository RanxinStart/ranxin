pub mod handler;
pub mod schema;
pub mod sign;

pub use sign::Verifier;

use std::sync::Arc;

use axum::{extract::DefaultBodyLimit, routing::get, Json, Router};
use utoipa::openapi::security::{ApiKey, ApiKeyValue, SecurityScheme};
use utoipa_axum::{router::OpenApiRouter, routes};

use crate::state::AppState;

/// Agent 能力路由与 OpenAPI 描述。
///
/// 一个能力一条路径。`routes!` 返回单个 MethodRouter，一次传多个 handler 会
/// 合并到同一条路径上，因此逐个注册。
pub fn routes() -> Router<AppState> {
    // 上传整包，请求体上限沿用包限制加余量。
    let limit = DefaultBodyLimit::max(ranxin_skill::package::MAX_PACKAGE + 256 * 1024);

    let (router, mut api) = OpenApiRouter::new()
        .routes(routes!(handler::list_folders))
        .routes(routes!(handler::search_skills))
        .routes(routes!(handler::load_skill))
        .routes(routes!(handler::export_skill))
        .routes(routes!(handler::upload_skill))
        .split_for_parts();

    api.info.title = "Ranxin 技能库 Agent API".into();
    api.info.version = env!("CARGO_PKG_VERSION").into();
    api.info.description = Some(
        "技能库的 Agent 能力接口。每个能力一条 POST 路径；除 upload_skill 外参数都在 JSON 请求体里。\
         身份由 SSH 请求签名确认：需要同时提供 x-rx-principal、x-rx-canon、x-rx-sig 三个头，\
         canonical string 为 `v1|POST|<路径与查询串>|<请求体 SHA-256>|<Unix 秒>`。"
            .into(),
    );
    if let Some(components) = api.components.as_mut() {
        components.add_security_scheme(
            "rxSignature",
            SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::new("x-rx-sig"))),
        );
    }

    let spec = Arc::new(api);
    router
        .route(
            "/api/agent/openapi.json",
            get(move || {
                let spec = spec.clone();
                async move { Json(spec) }
            }),
        )
        // 上传整包，请求体上限沿用包限制加余量；其余能力体量小，放宽无副作用。
        .layer(limit)
}
