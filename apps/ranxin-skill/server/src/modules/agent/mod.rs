pub mod handler;
pub mod schema;
pub mod sign;

pub use sign::Verifier;

use std::sync::Arc;

use axum::{extract::DefaultBodyLimit, http::header, routing::get, Json, Router};
use utoipa::openapi::{
    security::{ApiKey, ApiKeyValue, SecurityScheme},
    server::Server,
};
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
        .routes(routes!(handler::create_folder))
        .routes(routes!(handler::search_skills))
        .routes(routes!(handler::resolve_skill))
        .routes(routes!(handler::load_skill))
        .routes(routes!(handler::export_skill))
        .routes(routes!(handler::upload_skill))
        .routes(routes!(handler::check_skill))
        .routes(routes!(handler::move_skill))
        .routes(routes!(handler::list_skill_versions))
        .routes(routes!(handler::list_drafts))
        .routes(routes!(handler::publish_draft))
        .routes(routes!(handler::activate_skill_version))
        .routes(routes!(handler::rename_folder))
        .routes(routes!(handler::update_folder_description))
        .routes(routes!(handler::update_skill_tags))
        .routes(routes!(handler::delete_empty_folder))
        .routes(routes!(handler::archive_skill))
        .routes(routes!(handler::list_archived_skills))
        .routes(routes!(handler::restore_skill))
        .routes(routes!(handler::delete_draft))
        .routes(routes!(handler::export_folder_bundle))
        .routes(routes!(handler::import_folder_bundle))
        .split_for_parts();

    api.info.title = "Ranxin 技能库 Agent API".into();
    api.info.contact = None;
    api.info.license = None;
    api.info.version = env!("CARGO_PKG_VERSION").into();
    api.info.description = Some(
        "技能库的 Agent 能力接口。每个能力一条 POST 路径。check_skill、upload_skill 和 import_folder_bundle 使用二进制请求体，其余使用 JSON。\
         身份由 SSH 请求签名确认：x-rx-principal、x-rx-canon、x-rx-sig 三个头必须同时提供，\
         canonical string 为 `v1|POST|<路径与查询串>|<请求体 SHA-256>|<Unix 秒>|<nonce>`，nonce 为 32 位小写十六进制且只能用一次。"
            .into(),
    );
    api.servers = Some(vec![Server::new("https://skill.ranxin.cc")]);

    let components = api.components.get_or_insert_with(Default::default);
    components.add_security_scheme(
        "RxPrincipal",
        SecurityScheme::ApiKey(ApiKey::Header(ApiKeyValue::with_description(
            "x-rx-principal",
            "在 Control 认领并启用的签名者名称",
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
            "ssh-keygen -Y sign -n ranxin-skill 输出（base64），对 x-rx-canon 解码后的字符串签名",
        ))),
    );

    let labels = ranxin_skill::tags::TAGS
        .iter()
        .map(|tag| format!("{}（{}）", tag.id, tag.label))
        .collect::<Vec<_>>()
        .join("、");
    let rules = ranxin_skill::package::upload_rules();
    for path in ["/api/agent/check_skill", "/api/agent/upload_skill"] {
        if let Some(operation) = api.paths.paths.get_mut(path).and_then(|path| path.post.as_mut()) {
            let description = operation.description.get_or_insert_with(String::new);
            description.push_str("\n\n");
            description.push_str(&rules);
        }
    }
    if let Some(upload) = api
        .paths
        .paths
        .get_mut("/api/agent/upload_skill")
        .and_then(|path| path.post.as_mut())
    {
        if let Some(tags) = upload.parameters.as_mut().and_then(|params| {
            params.iter_mut().find_map(|param| match param {
                utoipa::openapi::RefOr::T(value) if value.name == "tags" => Some(value),
                _ => None,
            })
        }) {
            tags.description = Some(format!(
                "至少一个预设标签，多个标签用半角逗号分隔。可选值：{labels}。"
            ));
        }
    }

    let spec = Arc::new(api);
    router
        .route(
            "/api/agent/openapi.json",
            get(move || {
                let spec = spec.clone();
                // 清单公开可读，但随代码发布变化，不允许中间层缓存。
                async move { ([(header::CACHE_CONTROL, "no-store")], Json(spec)) }
            }),
        )
        // 上传整包，请求体上限沿用包限制加余量；其余能力体量小，放宽无副作用。
        .layer(limit)
}
