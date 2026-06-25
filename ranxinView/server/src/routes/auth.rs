use actix_web::{web, HttpResponse};
use serde::{Deserialize, Serialize};
use std::sync::Mutex;

use rusqlite::Connection;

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
    db: web::Data<Mutex<Connection>>,
) -> Result<HttpResponse, AppError> {
    let conn = db.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    let result = conn.query_row(
        "SELECT password_hash, role FROM users WHERE username = ?1",
        rusqlite::params![body.username],
        |row| {
            let hash: String = row.get(0)?;
            let role: String = row.get(1)?;
            Ok((hash, role))
        },
    );

    match result {
        Ok((hash, role)) => {
            let valid =
                bcrypt::verify(&body.password, &hash).map_err(|e| AppError::Internal(e.to_string()))?;

            if !valid {
                return Err(AppError::Unauthorized("Invalid password".to_string()));
            }

            let token = jwt::create_token(&body.username, &role, &config.jwt_secret, config.jwt_expiry_hours);
            let expires_at =
                (chrono::Utc::now() + chrono::Duration::hours(config.jwt_expiry_hours)).timestamp() as usize;

            Ok(HttpResponse::Ok().json(LoginResponse { token, expires_at }))
        }
        Err(_) => Err(AppError::Unauthorized("Invalid username".to_string())),
    }
}
