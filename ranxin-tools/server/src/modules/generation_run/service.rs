use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

async fn load_run_images(pool: &PgPool, run_id: Uuid) -> Result<Vec<GenerationRunImage>, AppError> {
    let images = sqlx::query_as::<_, GenerationRunImage>(
        "SELECT * FROM generation_run_images WHERE run_id = $1 ORDER BY sort_order ASC"
    )
    .bind(run_id)
    .fetch_all(pool)
    .await?;
    Ok(images)
}

pub async fn list_runs(pool: &PgPool, item_id: Uuid) -> Result<Vec<GenerationRunDetail>, AppError> {
    let runs = sqlx::query_as::<_, GenerationRun>(
        "SELECT * FROM generation_runs WHERE prompt_item_id = $1 ORDER BY created_at DESC"
    )
    .bind(item_id)
    .fetch_all(pool)
    .await?;

    let mut details = Vec::with_capacity(runs.len());
    for run in runs {
        let images = load_run_images(pool, run.id).await?;
        details.push(GenerationRunDetail { run, images });
    }
    Ok(details)
}

pub async fn create_run(pool: &PgPool, item_id: Uuid, req: CreateGenerationRunReq) -> Result<GenerationRunDetail, AppError> {
    let mut tx = pool.begin().await?;

    let version_id: Option<(Uuid,)> = sqlx::query_as(
        "SELECT id FROM prompt_versions WHERE prompt_item_id = $1 ORDER BY version_number DESC LIMIT 1"
    )
    .bind(item_id)
    .fetch_optional(&mut *tx)
    .await?;
    let version_id = version_id.map(|r| r.0);

    let run = sqlx::query_as::<_, GenerationRun>(
        "INSERT INTO generation_runs (prompt_item_id, prompt_version_id, input_image_url, effect_rating, notes)
         VALUES ($1, $2, $3, $4, $5) RETURNING *"
    )
    .bind(item_id)
    .bind(version_id)
    .bind(req.input_image_url)
    .bind(req.effect_rating)
    .bind(req.notes)
    .fetch_one(&mut *tx)
    .await?;

    for img in req.output_images {
        sqlx::query(
            "INSERT INTO generation_run_images (run_id, cos_key, cos_url, filename, sort_order)
             VALUES ($1, $2, $3, $4, $5)"
        )
        .bind(run.id)
        .bind(img.cos_key)
        .bind(img.cos_url)
        .bind(img.filename)
        .bind(img.sort_order)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;

    let images = load_run_images(pool, run.id).await?;
    Ok(GenerationRunDetail { run, images })
}

pub async fn update_run(pool: &PgPool, item_id: Uuid, run_id: Uuid, req: UpdateRunRatingReq) -> Result<GenerationRunDetail, AppError> {
    let run = sqlx::query_as::<_, GenerationRun>(
        "UPDATE generation_runs SET effect_rating = $1, notes = $2
         WHERE id = $3 AND prompt_item_id = $4 RETURNING *"
    )
    .bind(req.effect_rating)
    .bind(req.notes)
    .bind(run_id)
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("GenerationRun not found".to_string()))?;

    let images = load_run_images(pool, run.id).await?;
    Ok(GenerationRunDetail { run, images })
}

pub async fn delete_run(pool: &PgPool, item_id: Uuid, run_id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM generation_runs WHERE id = $1 AND prompt_item_id = $2")
        .bind(run_id)
        .bind(item_id)
        .execute(pool)
        .await?;
    Ok(())
}
