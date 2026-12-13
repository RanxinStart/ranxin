use crate::{error::AppError, state::AppState};
use axum::{
    extract::{OriginalUri, Request, State},
    middleware::Next,
    response::Response,
};

pub async fn require_auth(
    State(state): State<AppState>,
    mut request: Request,
    next: Next,
) -> Result<Response, AppError> {
    let path = request
        .extensions()
        .get::<OriginalUri>()
        .map(|uri| uri.0.path())
        .unwrap_or_else(|| request.uri().path());
    let identity = state
        .auth
        .authorize(request.headers(), request.method().as_str(), path)
        .await?;
    request.extensions_mut().insert(identity);
    Ok(next.run(request).await)
}
