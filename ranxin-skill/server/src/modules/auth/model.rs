use serde::{Deserialize, Serialize};

#[derive(Deserialize, Serialize)]
pub struct Login {
    pub username: String,
    pub password: String,
}

#[derive(Clone, Deserialize, Serialize)]
pub struct User {
    pub user_id: i32,
    pub sub: String,
    pub role: String,
    #[serde(skip_serializing)]
    pub exp: u64,
    #[serde(default, skip_serializing)]
    pub jti: String,
}
