use dotenvy::dotenv;

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub cos_secret_id: String,
    pub cos_secret_key: String,
    pub cos_bucket: String,
    pub cos_region: String,
}

impl Config {
    pub fn from_env() -> Self {
        dotenv().ok();
        Self {
            database_url: std::env::var("DATABASE_URL").expect("DATABASE_URL must be set"),
            cos_secret_id: std::env::var("COS_SECRET_ID").expect("COS_SECRET_ID must be set"),
            cos_secret_key: std::env::var("COS_SECRET_KEY").expect("COS_SECRET_KEY must be set"),
            cos_bucket: std::env::var("COS_BUCKET").expect("COS_BUCKET must be set"),
            cos_region: std::env::var("COS_REGION").expect("COS_REGION must be set"),
        }
    }
}
