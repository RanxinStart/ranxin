use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

/// 列出所有参考图，按 sort_order + created_at 排序
pub async fn list(pool: &PgPool) -> Result<Vec<ReferenceImage>, AppError> {
    let items = sqlx::query_as::<_, ReferenceImage>(
        "SELECT * FROM reference_images ORDER BY sort_order ASC, created_at DESC"
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

/// 新增参考图
pub async fn create(pool: &PgPool, req: CreateReferenceImageReq) -> Result<ReferenceImage, AppError> {
    let item = sqlx::query_as::<_, ReferenceImage>(
        "INSERT INTO reference_images (cos_key, cos_url, filename, content_hash, label)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *",
    )
    .bind(req.cos_key)
    .bind(req.cos_url)
    .bind(req.filename)
    .bind(req.content_hash)
    .bind(req.label)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

/// 更新参考图（label / sort_order）
pub async fn update(pool: &PgPool, id: Uuid, req: UpdateReferenceImageReq) -> Result<ReferenceImage, AppError> {
    let item = sqlx::query_as::<_, ReferenceImage>(
        "UPDATE reference_images
         SET label = COALESCE($2, label),
             sort_order = COALESCE($3, sort_order),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *",
    )
    .bind(id)
    .bind(req.label)
    .bind(req.sort_order)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("ReferenceImage not found".to_string()))?;
    Ok(item)
}

/// 删除参考图（只删数据库记录，COS 对象由 uploaded_images 统一管理）
pub async fn delete(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    let rows = sqlx::query("DELETE FROM reference_images WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?
        .rows_affected();
    if rows == 0 {
        return Err(AppError::NotFound("ReferenceImage not found".to_string()));
    }
    Ok(())
}
