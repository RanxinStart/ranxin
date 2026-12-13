use crate::{
    error::AppError,
    extract::Query,
    modules::{auth, memory, policy, project},
    state::AppState,
};
use axum::{
    extract::State,
    http::{Method, StatusCode},
    middleware,
    routing::get,
    Json, Router,
};
use serde::Deserialize;
use serde_json::{json, Value};

pub fn app(state: AppState) -> Router {
    let limits = [30, 60, 100, 120].map(|limit| {
        std::sync::Arc::new(auth::rate_limiter::RateLimiter::new(
            limit,
            std::time::Duration::from_secs(60),
            8192,
        ))
    });
    let trusted_proxy_ips = std::sync::Arc::new(state.config.trusted_proxy_ips.clone());
    let protected = memory::routes()
        .merge(project::routes())
        .merge(policy::routes())
        .route_layer(middleware::from_fn_with_state(
            state.clone(),
            auth::middleware::require_auth,
        ));
    Router::new()
        .route("/health", get(health))
        .nest(
            "/api",
            protected
                .merge(auth::routes())
                .route("/version", get(version))
                .route("/test", get(test)),
        )
        .fallback(|| async { AppError::not_found("Not Found") })
        .method_not_allowed_fallback(|| async {
            AppError::new(StatusCode::METHOD_NOT_ALLOWED, "Method Not Allowed")
        })
        .layer(axum::extract::DefaultBodyLimit::max(16 * 1024 * 1024))
        .layer(
            tower_http::cors::CorsLayer::new()
                .allow_origin(tower_http::cors::Any)
                .allow_headers(tower_http::cors::Any)
                .allow_methods([Method::GET, Method::POST, Method::DELETE, Method::OPTIONS]),
        )
        .layer(middleware::from_fn(
            move |request: axum::extract::Request, next: axum::middleware::Next| {
                let limits = limits.clone();
                let trusted_proxy_ips = trusted_proxy_ips.clone();
                async move {
                    let Some(path) = request
                        .extensions()
                        .get::<axum::extract::MatchedPath>()
                        .map(|p| p.as_str())
                    else {
                        return Ok(next.run(request).await);
                    };
                    if path == "/health" || request.method() == Method::OPTIONS {
                        return Ok(next.run(request).await);
                    }
                    let index = if request.method() == Method::DELETE
                        && (path == "/api/memories" || path == "/api/projects/{project_name}")
                        || request.method() == Method::POST && path == "/api/projects"
                    {
                        0
                    } else if path == "/api/version" || path == "/api/test" {
                        2
                    } else if path == "/api/policies"
                        || path == "/api/auth/verify"
                        || path.starts_with("/api/projects") && !path.ends_with("/search")
                        || request.method() == Method::DELETE
                        || path.ends_with("/feedback")
                        || matches!(
                            path,
                            "/api/memories/philosophy"
                                | "/api/memories/decision"
                                | "/api/memories/episodic"
                        )
                    {
                        1
                    } else {
                        3
                    };
                    let key = format!(
                        "{}:{}:{path}",
                        auth::handler::client_ip(&request, &trusted_proxy_ips),
                        request.method()
                    );
                    if !limits[index].allow(key) {
                        return Err(AppError::new(
                            StatusCode::TOO_MANY_REQUESTS,
                            "Too many requests",
                        ));
                    }
                    Ok(next.run(request).await)
                }
            },
        ))
        .with_state(state)
}
#[derive(Deserialize)]
struct HealthQuery {
    project_name: Option<String>,
}
async fn health(
    State(state): State<AppState>,
    Query(q): Query<HealthQuery>,
) -> Result<Json<Value>, AppError> {
    let total =
        memory::service::count(&state.pool, &memory::model::MemoryFilter::default(), None).await?;
    let mut result = json!({"status":"ok","memories_count":total});
    if let Some(name) = q.project_name {
        result["project_memories_count"] = json!(
            memory::service::count(
                &state.pool,
                &memory::model::MemoryFilter {
                    project_name: Some(name),
                    ..Default::default()
                },
                None
            )
            .await?
        );
    }
    Ok(Json(result))
}
async fn version(State(state): State<AppState>) -> Json<Value> {
    Json(
        json!({"version":env!("CARGO_PKG_VERSION"),"build_time":state.config.build_time,"server":"ranxin-agent-memory"}),
    )
}
async fn test() -> Json<Value> {
    Json(
        json!({"status":"ok","server":"ranxin-agent-memory","version":env!("CARGO_PKG_VERSION"),"message":"Server is running. Use a valid API key with X-API-Key header to access protected endpoints.","endpoints":{"public":["/health","/api/test"],"protected":["/api/memories","/api/projects"]}}),
    )
}
