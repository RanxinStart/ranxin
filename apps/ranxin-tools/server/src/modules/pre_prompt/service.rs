use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

async fn get_admin_user_id(pool: &PgPool) -> Result<Uuid, AppError> {
    let row: (Uuid,) = sqlx::query_as("SELECT id FROM users WHERE username = 'admin'")
        .fetch_one(pool)
        .await?;
    Ok(row.0)
}

pub async fn list_pre_prompts(pool: &PgPool) -> Result<Vec<PrePrompt>, AppError> {
    let user_id = get_admin_user_id(pool).await?;
    let items = sqlx::query_as::<_, PrePrompt>(
        "SELECT * FROM pre_prompts WHERE user_id = $1 ORDER BY updated_at DESC"
    )
    .bind(user_id)
    .fetch_all(pool)
    .await?;
    Ok(items)
}

pub async fn create_pre_prompt(pool: &PgPool, req: CreatePrePromptReq) -> Result<PrePrompt, AppError> {
    let user_id = get_admin_user_id(pool).await?;
    let content = req.content.unwrap_or_default();
    let item = sqlx::query_as::<_, PrePrompt>(
        "INSERT INTO pre_prompts (user_id, title, content) VALUES ($1, $2, $3) RETURNING *"
    )
    .bind(user_id)
    .bind(req.title)
    .bind(content)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn update_pre_prompt(pool: &PgPool, id: Uuid, req: UpdatePrePromptReq) -> Result<PrePrompt, AppError> {
    let user_id = get_admin_user_id(pool).await?;
    let existing = sqlx::query_as::<_, PrePrompt>("SELECT * FROM pre_prompts WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(user_id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("PrePrompt not found".to_string()))?;

    let title = req.title.unwrap_or(existing.title);
    let content = req.content.unwrap_or(existing.content);

    let updated = sqlx::query_as::<_, PrePrompt>(
        "UPDATE pre_prompts SET title = $1, content = $2, updated_at = NOW() WHERE id = $3 RETURNING *"
    )
    .bind(title)
    .bind(content)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(updated)
}

pub async fn delete_pre_prompt(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    let user_id = get_admin_user_id(pool).await?;
    sqlx::query("DELETE FROM pre_prompts WHERE id = $1 AND user_id = $2")
        .bind(id)
        .bind(user_id)
        .execute(pool)
        .await?;
    Ok(())
}
