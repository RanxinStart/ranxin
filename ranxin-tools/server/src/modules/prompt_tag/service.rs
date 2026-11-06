use crate::error::AppError;
use sqlx::PgPool;
use std::collections::HashMap;
use uuid::Uuid;
use super::model::*;

/// 批量装配图片标签：按 image_id 分组，供 prompt_item 目录的图片载荷复用
pub async fn fetch_tags_map(
    pool: &PgPool,
    image_ids: &[Uuid],
) -> Result<HashMap<Uuid, Vec<PromptTag>>, AppError> {
    #[derive(sqlx::FromRow)]
    struct TagRow {
        image_id: Uuid,
        id: Uuid,
        name: String,
        created_at: chrono::DateTime<chrono::Utc>,
    }

    let mut map: HashMap<Uuid, Vec<PromptTag>> = HashMap::new();
    if image_ids.is_empty() {
        return Ok(map);
    }

    let rows = sqlx::query_as::<_, TagRow>(
        "SELECT it.image_id, t.id, t.name, t.created_at
         FROM prompt_item_image_tags it
         JOIN prompt_tags t ON t.id = it.tag_id
         WHERE it.image_id = ANY($1)
         ORDER BY t.name ASC",
    )
    .bind(image_ids)
    .fetch_all(pool)
    .await?;

    for row in rows {
        map.entry(row.image_id).or_default().push(PromptTag {
            id: row.id,
            name: row.name,
            created_at: row.created_at,
        });
    }
    Ok(map)
}

pub async fn list_tags(pool: &PgPool) -> Result<Vec<PromptTagListItem>, AppError> {
    let items = sqlx::query_as::<_, PromptTagListItem>(
        "SELECT t.id, t.name, t.created_at, COALESCE(c.cnt, 0) AS image_count
         FROM prompt_tags t
         LEFT JOIN (
             SELECT tag_id, COUNT(*) AS cnt
             FROM prompt_item_image_tags
             GROUP BY tag_id
         ) c ON c.tag_id = t.id
         ORDER BY t.name ASC",
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

pub async fn create_tag(pool: &PgPool, req: CreatePromptTagReq) -> Result<PromptTag, AppError> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("标签名不能为空".to_string()));
    }
    if name.chars().count() > 50 {
        return Err(AppError::BadRequest("标签名最多 50 个字符".to_string()));
    }
    let tag = sqlx::query_as::<_, PromptTag>(
        "INSERT INTO prompt_tags (name) VALUES ($1) RETURNING *",
    )
    .bind(name)
    .fetch_one(pool)
    .await
    .map_err(map_unique_violation)?;
    Ok(tag)
}

pub async fn update_tag(
    pool: &PgPool,
    id: Uuid,
    req: UpdatePromptTagReq,
) -> Result<PromptTag, AppError> {
    let name = req.name.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("标签名不能为空".to_string()));
    }
    if name.chars().count() > 50 {
        return Err(AppError::BadRequest("标签名最多 50 个字符".to_string()));
    }
    let tag = sqlx::query_as::<_, PromptTag>(
        "UPDATE prompt_tags SET name = $1 WHERE id = $2 RETURNING *",
    )
    .bind(name)
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(map_unique_violation)?
    .ok_or_else(|| AppError::NotFound("Tag not found".to_string()))?;
    Ok(tag)
}

pub async fn delete_tag(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM prompt_tags WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// 重设单张图片的标签集合：事务内先清后插，返回最新标签列表
pub async fn set_image_tags(
    pool: &PgPool,
    image_id: Uuid,
    tag_ids: Vec<Uuid>,
) -> Result<Vec<PromptTag>, AppError> {
    let exists: Option<(Uuid,)> =
        sqlx::query_as("SELECT id FROM prompt_item_images WHERE id = $1")
            .bind(image_id)
            .fetch_optional(pool)
            .await?;
    if exists.is_none() {
        return Err(AppError::NotFound("Image not found".to_string()));
    }

    // 去重后校验标签都存在，避免外键错误暴露为 500
    let mut unique_ids: Vec<Uuid> = Vec::new();
    for id in tag_ids {
        if !unique_ids.contains(&id) {
            unique_ids.push(id);
        }
    }
    if !unique_ids.is_empty() {
        let count: (i64,) =
            sqlx::query_as("SELECT COUNT(*) FROM prompt_tags WHERE id = ANY($1)")
                .bind(&unique_ids)
                .fetch_one(pool)
                .await?;
        if count.0 != unique_ids.len() as i64 {
            return Err(AppError::BadRequest("包含不存在的标签".to_string()));
        }
    }

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM prompt_item_image_tags WHERE image_id = $1")
        .bind(image_id)
        .execute(&mut *tx)
        .await?;
    for tag_id in &unique_ids {
        sqlx::query(
            "INSERT INTO prompt_item_image_tags (image_id, tag_id) VALUES ($1, $2)
             ON CONFLICT DO NOTHING",
        )
        .bind(image_id)
        .bind(tag_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    let tags = sqlx::query_as::<_, PromptTag>(
        "SELECT t.* FROM prompt_tags t
         JOIN prompt_item_image_tags it ON it.tag_id = t.id
         WHERE it.image_id = $1
         ORDER BY t.name ASC",
    )
    .bind(image_id)
    .fetch_all(pool)
    .await?;
    Ok(tags)
}

fn map_unique_violation(err: sqlx::Error) -> AppError {
    if let sqlx::Error::Database(db_err) = &err {
        if db_err.code().as_deref() == Some("23505") {
            return AppError::BadRequest("同名标签已存在".to_string());
        }
    }
    AppError::Database(err)
}
