use crate::error::{Error, Result};
use ranxin_skill::folders::Target;
use serde::Serialize;
use uuid::Uuid;

#[derive(Serialize, sqlx::FromRow, utoipa::ToSchema)]
pub struct Folder {
    #[schema(value_type = String, format = "uuid")]
    pub id: Uuid,
    pub name: String,
}

pub async fn list(pool: &sqlx::PgPool) -> Result<Vec<Folder>> {
    Ok(
        sqlx::query_as("SELECT id, name FROM skill_folders ORDER BY (id = $1) DESC, name, id")
            .bind(ranxin_skill::folders::SHARED_ID)
            .fetch_all(pool)
            .await?,
    )
}

pub async fn resolve(tx: &mut sqlx::PgConnection, target: Target) -> Result<Uuid> {
    match target {
        Target::Existing(id) => sqlx::query_scalar("SELECT id FROM skill_folders WHERE id = $1")
            .bind(id)
            .fetch_optional(tx)
            .await?
            .ok_or_else(|| Error::bad("技能文件夹不存在，请重新查询")),
        Target::New(name) => {
            let key = name.to_lowercase();
            Ok(sqlx::query_scalar(
                "INSERT INTO skill_folders (id, name, name_key) VALUES ($1, $2, $3)
                ON CONFLICT (name_key) DO UPDATE SET name_key = EXCLUDED.name_key RETURNING id",
            )
            .bind(Uuid::new_v4())
            .bind(name)
            .bind(key)
            .fetch_one(tx)
            .await?)
        }
    }
}
