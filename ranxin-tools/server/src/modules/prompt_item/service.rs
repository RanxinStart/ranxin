use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

pub async fn list_prompt_items(pool: &PgPool) -> Result<Vec<PromptItem>, AppError> {
    let items = sqlx::query_as::<_, PromptItem>(
        "SELECT * FROM prompt_items ORDER BY updated_at DESC"
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

pub async fn create_prompt_item(pool: &PgPool, req: CreatePromptItemReq) -> Result<PromptItem, AppError> {
    let item = sqlx::query_as::<_, PromptItem>(
        "INSERT INTO prompt_items (name, description, current_prompt, pre_prompt_id)
         VALUES ($1, $2, $3, $4) RETURNING *"
    )
    .bind(req.name)
    .bind(req.description)
    .bind(req.current_prompt)
    .bind(req.pre_prompt_id)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn get_prompt_item(pool: &PgPool, id: Uuid) -> Result<PromptItem, AppError> {
    let item = sqlx::query_as::<_, PromptItem>("SELECT * FROM prompt_items WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("PromptItem not found".to_string()))?;
    Ok(item)
}

pub async fn get_prompt_item_detail(pool: &PgPool, id: Uuid) -> Result<PromptItemDetail, AppError> {
    let item = get_prompt_item(pool, id).await?;

    let pre_prompt = if let Some(pre_prompt_id) = item.pre_prompt_id {
        sqlx::query_as::<_, PrePromptSummary>(
            "SELECT id, title, content FROM pre_prompts WHERE id = $1"
        )
        .bind(pre_prompt_id)
        .fetch_optional(pool)
        .await?
    } else {
        None
    };

    Ok(PromptItemDetail { item, pre_prompt })
}

pub async fn update_prompt_item(pool: &PgPool, id: Uuid, req: UpdatePromptItemReq) -> Result<PromptItem, AppError> {
    get_prompt_item(pool, id).await?;

    let item = sqlx::query_as::<_, PromptItem>(
        "UPDATE prompt_items
         SET name = $1, description = $2, current_prompt = $3, pre_prompt_id = $4,
             effect_rating = $5, updated_at = NOW()
         WHERE id = $6 RETURNING *"
    )
    .bind(req.name)
    .bind(req.description)
    .bind(req.current_prompt)
    .bind(req.pre_prompt_id)
    .bind(req.effect_rating)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn delete_prompt_item(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM prompt_items WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn fork_prompt_item(pool: &PgPool, id: Uuid) -> Result<PromptItem, AppError> {
    let source = get_prompt_item(pool, id).await?;

    let new_name = format!("{} (fork)", source.name);
    let item = create_prompt_item(pool, CreatePromptItemReq {
        name: new_name,
        description: source.description,
        current_prompt: source.current_prompt,
        pre_prompt_id: source.pre_prompt_id,
    }).await?;

    Ok(item)
}
