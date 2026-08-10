use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::json;

#[derive(Debug)]
pub enum AppError {
    /// 数据库错误
    Db(sqlx::Error),
    /// 资产未找到
    NotFound(String),
    /// 高危 SQL 拦截
    SqlBlocked(String),
    /// SQL 解析失败
    SqlParse(String),
    /// 加解密失败
    Crypto(String),
    /// IO 错误
    Io(std::io::Error),
    /// 参数校验
    BadRequest(String),
    /// 未授权
    Unauthorized(String),
    /// 请求过于频繁（限流触发）
    TooManyRequests(String),
    /// 内部错误
    Internal(String),
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, code, msg) = match self {
            AppError::Db(e) => (StatusCode::INTERNAL_SERVER_ERROR, "DB_ERROR", e.to_string()),
            AppError::NotFound(m) => (StatusCode::NOT_FOUND, "NOT_FOUND", m),
            AppError::SqlBlocked(m) => (StatusCode::FORBIDDEN, "SQL_BLOCKED", m),
            AppError::SqlParse(m) => (StatusCode::BAD_REQUEST, "SQL_PARSE_ERROR", m),
            AppError::Crypto(m) => (StatusCode::INTERNAL_SERVER_ERROR, "CRYPTO_ERROR", m),
            AppError::Io(e) => (StatusCode::INTERNAL_SERVER_ERROR, "IO_ERROR", e.to_string()),
            AppError::BadRequest(m) => (StatusCode::BAD_REQUEST, "BAD_REQUEST", m),
            AppError::Unauthorized(m) => (StatusCode::UNAUTHORIZED, "UNAUTHORIZED", m),
            AppError::TooManyRequests(m) => (StatusCode::TOO_MANY_REQUESTS, "TOO_MANY_REQUESTS", m),
            AppError::Internal(m) => (StatusCode::INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", m),
        };
        (status, Json(json!({ "code": code, "message": msg }))).into_response()
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            AppError::Db(e) => write!(f, "database error: {}", e),
            AppError::NotFound(m) => write!(f, "not found: {}", m),
            AppError::SqlBlocked(m) => write!(f, "sql blocked: {}", m),
            AppError::SqlParse(m) => write!(f, "sql parse error: {}", m),
            AppError::Crypto(m) => write!(f, "crypto error: {}", m),
            AppError::Io(e) => write!(f, "io error: {}", e),
            AppError::BadRequest(m) => write!(f, "bad request: {}", m),
            AppError::Unauthorized(m) => write!(f, "unauthorized: {}", m),
            AppError::TooManyRequests(m) => write!(f, "too many requests: {}", m),
            AppError::Internal(m) => write!(f, "internal error: {}", m),
        }
    }
}

impl std::error::Error for AppError {}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        AppError::Db(e)
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        AppError::Io(e)
    }
}

pub type AppResult<T> = Result<T, AppError>;
