mod config;
mod db;
mod error;
mod modules;
mod router;
mod state;

use state::AppState;
use std::{sync::Arc, time::Duration};

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt().init();
    let config = Arc::new(config::Config::from_env());
    let pool = db::pool::connect(&config.database_url).await;
    let http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(5))
        .timeout(Duration::from_secs(60))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .expect("HTTP client");
    let capability = modules::capability::Verifier::from_env().map(Arc::new);
    if capability.is_none() {
        tracing::warn!(
            "capability signing is disabled: set CAPABILITY_SIGNER or CAPABILITY_SIGNERS_URL"
        );
    }
    let state = AppState {
        config,
        pool,
        http,
        package_jobs: Arc::new(tokio::sync::Semaphore::new(4)),
        capability: capability.clone(),
    };
    if let Some(verifier) = capability {
        if verifier.is_remote() {
            let http = state.http.clone();
            verifier.refresh(&http).await;
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_secs(60)).await;
                    if !verifier.refresh(&http).await {
                        tracing::warn!("capability signer directory refresh failed");
                    }
                }
            });
        }
    }
    let listener = tokio::net::TcpListener::bind("0.0.0.0:80")
        .await
        .expect("listen on port 80");
    axum::serve(listener, router::routes(state))
        .await
        .expect("serve");
}
