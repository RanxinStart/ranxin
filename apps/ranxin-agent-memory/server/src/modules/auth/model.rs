use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize)]
pub struct AuthIdentity {
    pub label: String,
    pub subject: String,
    pub user_id: i64,
    pub client_id: Option<String>,
}

#[derive(Deserialize)]
pub struct LoginRequest {
    pub username: String,
    pub password: String,
}

#[derive(Serialize)]
pub struct LoginResponse {
    pub token: String,
}

#[derive(Clone, Deserialize, Serialize)]
pub(super) struct Claims {
    pub sub: String,
    pub exp: u64,
    #[serde(default)]
    pub user_id: i64,
    #[serde(default)]
    pub iss: Option<String>,
}
