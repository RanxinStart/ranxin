use actix_web::HttpResponse;
use serde::Serialize;

#[derive(Debug)]
pub enum AppError {
    NotFound(String),
    Unauthorized(String),
    BadRequest(String),
    TooManyRequests(String),
    Internal(String),
}

#[derive(Serialize)]
struct ErrorBody {
    error: String,
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotFound(msg) => write!(f, "NotFound: {}", msg),
            Self::Unauthorized(msg) => write!(f, "Unauthorized: {}", msg),
            Self::BadRequest(msg) => write!(f, "BadRequest: {}", msg),
            Self::TooManyRequests(msg) => write!(f, "TooManyRequests: {}", msg),
            Self::Internal(msg) => write!(f, "Internal: {}", msg),
        }
    }
}

impl actix_web::ResponseError for AppError {
    fn error_response(&self) -> HttpResponse {
        let (status, msg) = match self {
            Self::NotFound(m) => (actix_web::http::StatusCode::NOT_FOUND, m.clone()),
            Self::Unauthorized(m) => (actix_web::http::StatusCode::UNAUTHORIZED, m.clone()),
            Self::BadRequest(m) => (actix_web::http::StatusCode::BAD_REQUEST, m.clone()),
            Self::TooManyRequests(m) => (actix_web::http::StatusCode::TOO_MANY_REQUESTS, m.clone()),
            Self::Internal(m) => {
                log::error!("Internal error: {}", m);
                (actix_web::http::StatusCode::INTERNAL_SERVER_ERROR, "Internal server error".to_string())
            }
        };
        HttpResponse::build(status).json(ErrorBody { error: msg })
    }
}

impl From<sqlx::Error> for AppError {
    fn from(e: sqlx::Error) -> Self {
        match e {
            sqlx::Error::RowNotFound => Self::NotFound("resource not found".to_string()),
            _ => {
                log::error!("DB error: {}", e);
                Self::Internal(e.to_string())
            }
        }
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::Internal(e.to_string())
    }
}
