use serde::{Deserialize, Serialize};
#[derive(Clone, Deserialize, Serialize)]
pub struct Remote {
    pub endpoint: String,
    pub host: String,
    pub resource: String,
    pub target: String,
    pub token: String,
}
