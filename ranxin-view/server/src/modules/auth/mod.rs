pub mod handler;
pub mod jwt;
pub mod middleware;
pub mod model;
pub mod rate_limiter;
pub mod service;

pub use rate_limiter::RateLimiter;

use actix_web::web;

/// 注册 /api/auth/* 路由
pub fn routes() -> actix_web::Scope {
    web::scope("/auth").route("/login", web::post().to(handler::login))
}
