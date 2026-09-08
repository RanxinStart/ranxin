use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;
use super::model::*;

/// 已保存图片列表，按保存时间倒序（最新在前）
pub async fn list(pool: &PgPool) -> Result<Vec<GilbertImage>, AppError> {
    let items = sqlx::query_as::<_, GilbertImage>(
        "SELECT * FROM gilbert_images ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await?;
    Ok(items)
}

/// 写入保存记录（幂等）
///
/// cos_key 全局唯一；ON CONFLICT DO UPDATE 保证网络重试 / 同秒同名碰撞
/// 不产生重复行（后写覆盖，返回最新记录）。
#[allow(clippy::too_many_arguments)]
pub async fn upsert(
    pool: &PgPool,
    cos_key: &str,
    cos_url: &str,
    filename: &str,
    width: i32,
    height: i32,
    size_bytes: i64,
) -> Result<GilbertImage, AppError> {
    let img = sqlx::query_as::<_, GilbertImage>(
        "INSERT INTO gilbert_images (cos_key, cos_url, filename, width, height, size_bytes)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (cos_key) DO UPDATE
            SET cos_url = EXCLUDED.cos_url,
                filename = EXCLUDED.filename,
                width = EXCLUDED.width,
                height = EXCLUDED.height,
                size_bytes = EXCLUDED.size_bytes
         RETURNING *",
    )
    .bind(cos_key)
    .bind(cos_url)
    .bind(filename)
    .bind(width)
    .bind(height)
    .bind(size_bytes)
    .fetch_one(pool)
    .await?;
    Ok(img)
}

/// 删除保存记录（只删数据库记录，COS 对象保留——与其他模块策略一致）
pub async fn delete(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    let rows = sqlx::query("DELETE FROM gilbert_images WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?
        .rows_affected();
    if rows == 0 {
        return Err(AppError::NotFound("GilbertImage not found".to_string()));
    }
    Ok(())
}
