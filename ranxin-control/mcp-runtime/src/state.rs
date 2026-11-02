use std::{collections::HashMap, sync::Arc};
#[derive(Clone)]
pub(crate) struct Runtime {
    pub client: reqwest::Client,
    pub control: String,
    pub key_file: String,
    pub issuer: String,
    pub active: Arc<tokio::sync::Mutex<HashMap<String, tokio::sync::oneshot::Sender<()>>>>,
}
