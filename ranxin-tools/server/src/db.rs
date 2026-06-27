use sqlx::{postgres::PgPoolOptions, PgPool};
use std::time::Duration;

pub async fn init_pool(database_url: &str) -> PgPool {
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(3))
        .connect(database_url)
        .await
        .expect("Failed to create database pool");

    let schema = r#"
        CREATE TABLE IF NOT EXISTS scenes (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            name        VARCHAR(255) NOT NULL,
            description TEXT,
            prompt_template TEXT NOT NULL DEFAULT '',
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS scene_results (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            scene_id    UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
            name        VARCHAR(255) NOT NULL,
            notes       TEXT,
            result_meta JSONB,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS scene_images (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            scene_id    UUID NOT NULL REFERENCES scenes(id) ON DELETE CASCADE,
            result_id   UUID REFERENCES scene_results(id) ON DELETE CASCADE,
            cos_key     VARCHAR(500) NOT NULL,
            cos_url     VARCHAR(1000) NOT NULL,
            filename    VARCHAR(255) NOT NULL,
            caption     TEXT,
            sort_order  INT NOT NULL DEFAULT 0,
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_scene_images_scene ON scene_images(scene_id);
        CREATE INDEX IF NOT EXISTS idx_scene_images_result ON scene_images(result_id);
        CREATE INDEX IF NOT EXISTS idx_scene_results_scene ON scene_results(scene_id);

        CREATE TABLE IF NOT EXISTS users (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            username    VARCHAR(100) NOT NULL UNIQUE,
            display_name VARCHAR(255),
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS pre_prompts (
            id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            title       VARCHAR(255) NOT NULL,
            content     TEXT NOT NULL DEFAULT '',
            created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS idx_pre_prompts_user ON pre_prompts(user_id);
    "#;

    for q in schema.split(';') {
        let q = q.trim();
        if !q.is_empty() {
            sqlx::query(q).execute(&pool).await.expect("Failed to initialize database schema");
        }
    }

    // 确保 admin 用户存在
    sqlx::query("INSERT INTO users (username, display_name) VALUES ('admin', 'Administrator') ON CONFLICT (username) DO NOTHING")
        .execute(&pool)
        .await
        .expect("Failed to ensure admin user");

    pool
}
