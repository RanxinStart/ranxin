use crate::config::Config;
use sqlx::PgPool;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub pool: PgPool,
    pub http: reqwest::Client,
    pub package_jobs: Arc<tokio::sync::Semaphore>,
    pub capability: Option<Arc<crate::modules::capability::Verifier>>,
}
