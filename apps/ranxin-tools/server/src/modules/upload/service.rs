use crate::error::AppError;
use sqlx::PgPool;
use super::model::*;

/// 通过 content_hash 查找已上传的图片记录（去重核心）
///
/// 命中即表示该内容的图片已存在于 COS，可直接复用 cos_url，跳过上传。
pub async fn find_by_hash(pool: &PgPool, content_hash: &str) -> Option<UploadedImage> {
    sqlx::query_as::<_, UploadedImage>(
        "SELECT * FROM uploaded_images WHERE content_hash = $1 LIMIT 1",
    )
    .bind(content_hash)
    .fetch_optional(pool)
    .await
    .ok()
    .flatten()
}

/// 确认上传成功，写入全局注册表（幂等）
///
/// 使用 ON CONFLICT (content_hash) DO UPDATE，保证重复确认不会报错。
pub async fn upsert(pool: &PgPool, req: ConfirmUploadReq) -> Result<UploadedImage, AppError> {
    let img = sqlx::query_as::<_, UploadedImage>(
        "INSERT INTO uploaded_images (content_hash, cos_key, cos_url, content_type, size_bytes, app, tool)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (content_hash) DO UPDATE
            SET cos_key = EXCLUDED.cos_key,
                cos_url = EXCLUDED.cos_url,
                content_type = EXCLUDED.content_type,
                size_bytes = EXCLUDED.size_bytes
         RETURNING *",
    )
    .bind(req.content_hash)
    .bind(req.cos_key)
    .bind(req.cos_url)
    .bind(req.content_type)
    .bind(req.size_bytes)
    .bind(req.app)
    .bind(req.tool)
    .fetch_one(pool)
    .await?;
    Ok(img)
}
