pub mod handler;
pub mod limiter;
pub(crate) mod memory_agent;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};

use crate::state::AppState;

/// 公开的验签目录，挂载点为 `/api/signers/allowed`，不经 auth_middleware。
/// 只返回启用且未过期的 principal、公钥、映射用户与到期时间。
pub fn public_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::allowed))
        .route("/touch", axum::routing::post(handler::touch))
}

/// 管理接口，挂载点为 `/api/signers`，由 auth_middleware 保护。
pub fn management_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list))
        .route("/claims/{keyid}", get(handler::claim_info))
        .route("/claims/{keyid}/claim", post(handler::claim))
        .route("/{id}/activate", post(handler::activate))
        .route(
            "/{id}",
            axum::routing::put(handler::update).delete(handler::delete),
        )
}

#[cfg(test)]
mod tests {
    use crate::modules::mcp::tests::{lazy_state, send};
    use axum::http::StatusCode;
    use serde_json::Value;
    use tower_cookies::CookieManagerLayer;

    #[tokio::test]
    async fn management_router_rejects_direct_creation() {
        let app = super::management_routes().with_state(lazy_state());
        assert_eq!(
            send(&app, "POST", "/", Value::Null).await.status(),
            StatusCode::METHOD_NOT_ALLOWED,
        );
    }

    #[tokio::test]
    async fn allowed_signers_is_mounted_publicly_and_management_requires_login() {
        let state = lazy_state();
        let app = crate::router::app_routes(state.clone())
            .with_state(state.clone())
            .layer(CookieManagerLayer::new());
        assert_eq!(
            send(&app, "GET", "/api/signers/allowed", Value::Null)
                .await
                .status(),
            StatusCode::INTERNAL_SERVER_ERROR,
            "allowed route must reach the handler (database unavailable)"
        );
        assert_eq!(
            send(&app, "GET", "/api/signers", Value::Null)
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            send(
                &app,
                "POST",
                "/api/signers/register",
                serde_json::json!({ "public_key": "ssh-rsa AAAAB3Nza" })
            )
            .await
            .status(),
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            send(
                &app,
                "GET",
                "/api/signers/claims/019ab123-4567-7890-abcd-ef0123456789",
                Value::Null
            )
            .await
            .status(),
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            send(
                &app,
                "POST",
                "/api/signers/allowed/touch",
                serde_json::json!({ "principal": "someone" })
            )
            .await
            .status(),
            StatusCode::INTERNAL_SERVER_ERROR,
            "touch route must reach the handler (database unavailable)"
        );
    }
}
