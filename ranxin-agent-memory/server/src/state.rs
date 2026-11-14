use crate::{
    config::Config, embedder::Embedder, llm::FactExtractor, modules::auth::service::AuthService,
};
use sqlx::PgPool;
use std::sync::Arc;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub config: Arc<Config>,
    pub embedder: Arc<dyn Embedder>,
    pub facts: Arc<dyn FactExtractor>,
    pub auth: Arc<AuthService>,
}
