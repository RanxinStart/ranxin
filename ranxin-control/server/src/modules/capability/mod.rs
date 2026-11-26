pub mod handler;
pub mod model;
pub mod service;

use axum::{
    routing::{get, post},
    Router,
};

use crate::state::AppState;

/// 公开的验签目录，挂载点为 `/api/capability/allowed`，不经 auth_middleware。
/// 只返回启用且未过期的 principal、公钥、映射用户与到期时间。
pub fn public_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::allowed))
        .route("/touch", axum::routing::post(handler::touch))
}

/// 管理接口，挂载点为 `/api/capability/signers`，由 auth_middleware 保护。
pub fn management_routes() -> Router<AppState> {
    Router::new()
        .route("/", get(handler::list).post(handler::create))
        .route("/issue", post(handler::issue))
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
    async fn allowed_signers_is_mounted_publicly_and_management_requires_login() {
        let state = lazy_state();
        let app = crate::router::app_routes(state.clone())
            .with_state(state.clone())
            .layer(CookieManagerLayer::new());
        assert_eq!(
            send(&app, "GET", "/api/capability/allowed", Value::Null)
                .await
                .status(),
            StatusCode::INTERNAL_SERVER_ERROR,
            "allowed route must reach the handler (database unavailable)"
        );
        assert_eq!(
            send(&app, "GET", "/api/capability/signers", Value::Null)
                .await
                .status(),
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            send(
                &app,
                "POST",
                "/api/capability/allowed/touch",
                serde_json::json!({ "principal": "someone" })
            )
            .await
            .status(),
            StatusCode::INTERNAL_SERVER_ERROR,
            "touch route must reach the handler (database unavailable)"
        );
    }
}
