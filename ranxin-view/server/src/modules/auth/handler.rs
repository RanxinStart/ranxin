use actix_web::{web, HttpRequest, HttpResponse};
use sqlx::{PgPool, Row};

use crate::config::Config;
use crate::error::AppError;
use crate::modules::auth::jwt;
use crate::modules::auth::RateLimiter;

use super::model::{LoginRequest, LoginResponse};
use super::service::extract_ip;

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
