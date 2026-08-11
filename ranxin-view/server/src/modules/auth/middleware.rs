use actix_web::HttpMessage;

use crate::error::AppError;
use crate::modules::auth::jwt;

/// Extract Bearer token from Authorization header, validate it,
/// and insert Claims into request extensions.
pub fn authenticate(req: &actix_web::HttpRequest, secret: &str) -> Result<(), AppError> {
    let auth_header = req
        .headers()
        .get("Authorization")
        .and_then(|v| v.to_str().ok())
        .ok_or_else(|| AppError::Unauthorized("Missing Authorization header".to_string()))?;

    let token = auth_header
        .strip_prefix("Bearer ")
        .ok_or_else(|| AppError::Unauthorized("Invalid Authorization format".to_string()))?;

    let claims = jwt::validate_token(token, secret)
        .map_err(|e| AppError::Unauthorized(format!("Invalid token: {}", e)))?;

    req.extensions_mut().insert(claims);
    Ok(())
}
