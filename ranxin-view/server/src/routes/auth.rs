use actix_web::{web, HttpRequest, HttpResponse};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row};

use crate::auth::jwt;
use crate::auth::RateLimiter;
use crate::config::Config;
use crate::error::AppError;

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub token: String,
    pub expires_at: usize,
}

pub async fn login(
    req: HttpRequest,
    body: web::Json<LoginRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
    rate_limiter: web::Data<RateLimiter>,
) -> Result<HttpResponse, AppError> {
    // IP + 用户名双维度限流
    let ip = extract_ip(&req);
    let rate_key = format!("{}:{}", ip, body.username);
    rate_limiter
        .check_and_record(&rate_key)
        .map_err(AppError::TooManyRequests)?;

    let row = sqlx::query("SELECT password_hash, role FROM users WHERE username = $1")
        .bind(&body.username)
        .fetch_optional(&**pool)
        .await?;

    match row {
        Some(row) => {
            let hash: String = row.try_get(0).map_err(AppError::from)?;
            let role: String = row.try_get(1).map_err(AppError::from)?;

            let valid = bcrypt::verify(&body.password, &hash)
                .map_err(|e| AppError::Internal(e.to_string()))?;

            if !valid {
                return Err(AppError::Unauthorized("Invalid password".to_string()));
            }

            let token = jwt::create_token(&body.username, &role, &config.jwt_secret, config.jwt_expiry_hours);
            let expires_at =
                (chrono::Utc::now() + chrono::Duration::hours(config.jwt_expiry_hours)).timestamp() as usize;

            Ok(HttpResponse::Ok().json(LoginResponse { token, expires_at }))
        }
        None => Err(AppError::Unauthorized("Invalid username".to_string())),
    }
}

/// 从请求头提取客户端 IP。
///
/// 优先级：`X-Real-IP` > `X-Forwarded-For`（取第一项） > `"Unknown"`。
fn extract_ip(req: &HttpRequest) -> String {
    if let Some(val) = req.headers().get("X-Real-IP").and_then(|v| v.to_str().ok()) {
        let trimmed = val.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    if let Some(val) = req
        .headers()
        .get("X-Forwarded-For")
        .and_then(|v| v.to_str().ok())
    {
        if let Some(first) = val.split(',').next() {
            let trimmed = first.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    "Unknown".to_string()
}
