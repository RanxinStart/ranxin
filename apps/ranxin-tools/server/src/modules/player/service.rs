use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

pub async fn list_players(pool: &PgPool) -> Result<Vec<Player>, AppError> {
    let items = sqlx::query_as::<_, Player>(
        "SELECT * FROM players ORDER BY sort_order ASC, created_at ASC"
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

pub async fn create_player(pool: &PgPool, req: CreatePlayerReq) -> Result<Player, AppError> {
    if req.nickname.trim().is_empty() {
        return Err(AppError::Internal("nickname is required".into()));
    }
    let item = sqlx::query_as::<_, Player>(
        "INSERT INTO players (nickname, notes) VALUES ($1, $2) RETURNING *"
    )
    .bind(req.nickname)
    .bind(req.notes)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn update_player(pool: &PgPool, id: Uuid, req: UpdatePlayerReq) -> Result<Player, AppError> {
    let existing = sqlx::query_as::<_, Player>("SELECT * FROM players WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("Player not found".to_string()))?;

    if let Some(ref nickname) = req.nickname {
        if nickname.trim().is_empty() {
            return Err(AppError::Internal("nickname is required".into()));
        }
    }

    let nickname = req.nickname.unwrap_or(existing.nickname);
    let notes = req.notes.unwrap_or(existing.notes);
    let sort_order = req.sort_order.unwrap_or(existing.sort_order);

    let updated = sqlx::query_as::<_, Player>(
        "UPDATE players SET nickname = $1, notes = $2, sort_order = $3, updated_at = NOW() WHERE id = $4 RETURNING *"
    )
    .bind(nickname)
    .bind(notes)
    .bind(sort_order)
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(updated)
}

pub async fn delete_player(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM players WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}
