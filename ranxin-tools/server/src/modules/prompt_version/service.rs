use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

pub async fn list_versions(pool: &PgPool, item_id: Uuid) -> Result<Vec<PromptVersion>, AppError> {
    let versions = sqlx::query_as::<_, PromptVersion>(
        "SELECT * FROM prompt_versions WHERE prompt_item_id = $1 ORDER BY created_at DESC"
    )
    .bind(item_id)
    .fetch_all(pool)
    .await?;
    Ok(versions)
}

pub async fn create_version(pool: &PgPool, item_id: Uuid, req: CreatePromptVersionReq) -> Result<PromptVersion, AppError> {
    if req.source_type != "text_iterate" && req.source_type != "image_to_prompt" {
        return Err(AppError::Internal("Invalid source_type".to_string()));
    }

    let mut tx = pool.begin().await?;

    let current: (String,) = sqlx::query_as(
        "SELECT current_prompt FROM prompt_items WHERE id = $1 FOR UPDATE"
    )
    .bind(item_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(|_| AppError::NotFound("PromptItem not found".to_string()))?;

    let next_number: (i32,) = sqlx::query_as(
        "SELECT COALESCE(MAX(version_number), 0) + 1 FROM prompt_versions WHERE prompt_item_id = $1"
    )
    .bind(item_id)
    .fetch_one(&mut *tx)
    .await?;

    let version = sqlx::query_as::<_, PromptVersion>(
        "INSERT INTO prompt_versions (prompt_item_id, version_number, source_type, input_prompt, output_prompt, input_image_url, effect_rating, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *"
    )
    .bind(item_id)
    .bind(next_number.0)
    .bind(&req.source_type)
    .bind(&current.0)
    .bind(&req.output_prompt)
    .bind(req.input_image_url)
    .bind(req.effect_rating)
    .bind(req.notes)
    .fetch_one(&mut *tx)
    .await?;

    sqlx::query(
        "UPDATE prompt_items SET current_prompt = $1, updated_at = NOW() WHERE id = $2"
    )
    .bind(&req.output_prompt)
    .bind(item_id)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;
    Ok(version)
}

pub async fn update_version(pool: &PgPool, item_id: Uuid, version_id: Uuid, req: UpdateVersionRatingReq) -> Result<PromptVersion, AppError> {
    let version = sqlx::query_as::<_, PromptVersion>(
        "UPDATE prompt_versions SET effect_rating = $1 WHERE id = $2 AND prompt_item_id = $3 RETURNING *"
    )
    .bind(req.effect_rating)
    .bind(version_id)
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("PromptVersion not found".to_string()))?;
    Ok(version)
}

pub async fn delete_version(pool: &PgPool, item_id: Uuid, version_id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM prompt_versions WHERE id = $1 AND prompt_item_id = $2")
        .bind(version_id)
        .bind(item_id)
        .execute(pool)
        .await?;
    Ok(())
}
