use crate::error::{Error, Result};
use ranxin_skill::folders::Target;
use serde::Serialize;
use uuid::Uuid;

#[derive(Serialize, sqlx::FromRow, utoipa::ToSchema)]
pub struct Folder {
    #[schema(value_type = String, format = "uuid")]
    pub id: Uuid,
    pub name: String,
    /// 收录范围，供浏览和上传时判断归属。
    pub description: String,
}

pub async fn list(pool: &sqlx::PgPool) -> Result<Vec<Folder>> {
    Ok(
        sqlx::query_as("SELECT id, name, description FROM skill_folders ORDER BY (id = $1) DESC, name, id")
            .bind(ranxin_skill::folders::SHARED_ID)
            .fetch_all(pool)
            .await?,
    )
}

pub async fn create(tx: &mut sqlx::PgConnection, name: &str, description: &str) -> Result<(Folder, bool)> {
    let key = name.to_lowercase();
    loop {
        let inserted = sqlx::query_as(
            "INSERT INTO skill_folders (id, name, name_key, description) VALUES ($1, $2, $3, $4)
         ON CONFLICT (name_key) DO NOTHING RETURNING id, name, description",
        )
        .bind(Uuid::new_v4())
        .bind(name)
        .bind(&key)
        .bind(description)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(folder) = inserted {
            return Ok((folder, true));
        }
        let existing =
            sqlx::query_as("SELECT id, name, description FROM skill_folders WHERE name_key = $1 FOR KEY SHARE")
                .bind(&key)
                .fetch_optional(&mut *tx)
                .await?;
        if let Some(folder) = existing {
            return Ok((folder, false));
        }
        // The conflicting folder was renamed or deleted before it could be locked.
    }
}

pub async fn lock_project(tx: &mut sqlx::PgConnection, id: Uuid) -> Result<Folder> {
    if id == ranxin_skill::folders::SHARED_ID {
        return Err(Error::bad("共享文件夹不能重命名或删除"));
    }
    sqlx::query_as("SELECT id, name, description FROM skill_folders WHERE id = $1 FOR UPDATE")
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(Error::missing)
}

pub async fn resolve(tx: &mut sqlx::PgConnection, target: Target) -> Result<Uuid> {
    match target {
        Target::Existing(id) => {
            sqlx::query_scalar("SELECT id FROM skill_folders WHERE id = $1 FOR KEY SHARE")
                .bind(id)
                .fetch_optional(tx)
                .await?
                .ok_or_else(|| Error::bad("技能文件夹不存在，请重新查询"))
        }
        Target::New { name, description } => Ok(create(tx, &name, &description).await?.0.id),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    #[ignore = "requires the isolated db_ranxin_skill_test database with the skill migration"]
    async fn creates_an_empty_project_and_reuses_it_for_upload() {
        let url = std::env::var("SKILL_TEST_DATABASE_URL").unwrap();
        let parsed = reqwest::Url::parse(&url).unwrap();
        assert_eq!(parsed.path(), "/db_ranxin_skill_test");
        assert!(matches!(parsed.host_str(), Some("127.0.0.1" | "localhost")));
        let pool = sqlx::PgPool::connect(&url).await.unwrap();
        let mut tx = pool.begin().await.unwrap();
        let name = format!("Test-{}", Uuid::new_v4());
        let (folder, created) = create(&mut tx, &name, "Test scope").await.ok().unwrap();
        assert!(created);
        let lowercase = name.to_lowercase();
        let (existing, created) = create(&mut tx, &lowercase, "Other scope").await.ok().unwrap();
        assert!(!created);
        assert_eq!(existing.id, folder.id);
        assert_eq!(existing.name, name);
        let resolved = resolve(&mut tx, Target::New { name: lowercase, description: "Test scope".into() }).await.ok().unwrap();
        assert_eq!(resolved, folder.id);
        tx.rollback().await.unwrap();
    }
}
