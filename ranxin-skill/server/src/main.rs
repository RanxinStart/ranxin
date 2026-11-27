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
    let signer = modules::agent::Verifier::from_env().map(Arc::new);
    if signer.is_none() {
        tracing::warn!("agent signing is disabled: set SIGNER or SIGNERS_URL");
    }
    let state = AppState {
        config,
        pool,
        http,
        package_jobs: Arc::new(tokio::sync::Semaphore::new(4)),
        signer: signer.clone(),
    };
    if let Some(verifier) = signer {
        if verifier.is_remote() {
            let http = state.http.clone();
            verifier.refresh(&http).await;
            tokio::spawn(async move {
                loop {
                    tokio::time::sleep(Duration::from_secs(60)).await;
                    if !verifier.refresh(&http).await {
                        tracing::warn!("signer directory refresh failed");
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
