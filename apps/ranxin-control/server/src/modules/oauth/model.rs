use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Resource {
    pub name: String,
    pub resource: String,
    pub scopes: Vec<String>,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct AuthorizeRequest {
    pub client_id: String,
    pub redirect_uri: String,
    pub response_type: String,
    pub resource: String,
    #[serde(default)]
    pub scope: String,
    pub code_challenge: String,
    pub code_challenge_method: String,
    #[serde(default)]
    pub state: String,
}

#[derive(Deserialize)]
pub struct Decision {
    pub request_id: String,
    pub csrf_token: String,
    pub approve: bool,
}

#[derive(Deserialize)]
pub struct RegisterRequest {
    #[serde(default)]
    pub client_name: String,
    pub redirect_uris: Vec<String>,
    #[serde(default)]
    pub token_endpoint_auth_method: Option<String>,
    #[serde(default)]
    pub grant_types: Option<Vec<String>>,
    #[serde(default)]
    pub response_types: Option<Vec<String>>,
}

#[derive(Deserialize)]
pub struct TokenRequest {
    pub grant_type: String,
    pub client_id: String,
    #[serde(default)]
    pub code: String,
    #[serde(default)]
    pub redirect_uri: String,
    #[serde(default)]
    pub code_verifier: String,
    pub resource: String,
    #[serde(default)]
    pub refresh_token: String,
    pub scope: Option<String>,
}

#[derive(Deserialize)]
pub struct InspectRequest {
    pub token: String,
    pub resource: String,
    #[serde(default)]
    pub required_scope: String,
    #[serde(default)]
    pub tool: String,
}

#[derive(Deserialize)]
pub struct RevokeRequest {
    pub token: String,
    pub client_id: String,
}

#[derive(FromRow)]
pub struct Client {
    pub client_id: String,
    pub client_name: String,
    pub redirect_uris: serde_json::Value,
}

#[derive(FromRow)]
pub struct PendingRequest {
    pub user_id: i32,
    pub request: serde_json::Value,
    pub csrf_hash: String,
}

#[derive(FromRow)]
pub struct Code {
    pub user_id: i32,
    pub client_id: String,
    pub redirect_uri: String,
    pub resource: String,
    pub scope: String,
    pub code_challenge: String,
}

#[derive(FromRow)]
pub struct Refresh {
    pub grant_id: uuid::Uuid,
    pub user_id: i32,
    pub client_id: String,
    pub resource: String,
    pub scope: String,
    pub used: bool,
    pub revoked: bool,
    pub expires_at: DateTime<Utc>,
}

#[derive(Serialize, FromRow)]
pub struct Grant {
    pub id: uuid::Uuid,
    pub client_name: String,
    pub resource: String,
    pub scope: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub revoked: bool,
}
