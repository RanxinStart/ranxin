use actix_web::{web, HttpResponse};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Row};

use crate::auth::jwt;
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
    body: web::Json<LoginRequest>,
    config: web::Data<Config>,
    pool: web::Data<PgPool>,
) -> Result<HttpResponse, AppError> {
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
