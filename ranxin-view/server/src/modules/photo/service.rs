use chrono::NaiveDate;
use sqlx::PgPool;

use crate::error::AppError;
use crate::modules::photo::model::CyberpunkPhoto;

/// 列出照片。`include_deleted` 为 true 时返回全部（含 hidden/deleted，管理端用），
/// 否则仅返回 active（画廊公开读取路径）。
pub async fn list_photos(
    pool: &PgPool,
    include_deleted: bool,
) -> Result<Vec<CyberpunkPhoto>, AppError> {
    let photos = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        SELECT * FROM cyberpunk_photos
        WHERE $1::bool OR status = 'active'
        ORDER BY sort_order ASC, id ASC
        "#,
    )
    .bind(include_deleted)
    .fetch_all(pool)
    .await?;
    Ok(photos)
}

pub async fn get_by_id(pool: &PgPool, id: i64) -> Result<CyberpunkPhoto, AppError> {
    let photo = sqlx::query_as::<_, CyberpunkPhoto>(
        "SELECT * FROM cyberpunk_photos WHERE id = $1",
    )
    .bind(id)
    .fetch_one(pool)
    .await?;
    Ok(photo)
}

pub async fn insert_photo(
    pool: &PgPool,
    photo: &CyberpunkPhoto,
) -> Result<CyberpunkPhoto, AppError> {
    let row = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        INSERT INTO cyberpunk_photos
            (cos_key, cos_url, filename, title, description, diary_date, width, height,
             size_bytes, mime_type, sort_order, status, source, uploaded_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
        ON CONFLICT (cos_key) DO UPDATE
            SET cos_url     = EXCLUDED.cos_url,
                filename    = EXCLUDED.filename,
                title       = EXCLUDED.title,
                description = EXCLUDED.description,
                diary_date  = EXCLUDED.diary_date,
                width       = EXCLUDED.width,
                height      = EXCLUDED.height,
                size_bytes  = EXCLUDED.size_bytes,
                mime_type   = EXCLUDED.mime_type,
                status      = 'active'
        RETURNING *
        "#,
    )
    .bind(&photo.cos_key)
    .bind(&photo.cos_url)
    .bind(&photo.filename)
    .bind(&photo.title)
    .bind(&photo.description)
    .bind(photo.diary_date)
    .bind(photo.width)
    .bind(photo.height)
    .bind(photo.size_bytes)
    .bind(&photo.mime_type)
    .bind(photo.sort_order)
    .bind(&photo.status)
    .bind(&photo.source)
    .bind(&photo.uploaded_by)
    .fetch_one(pool)
    .await?;
    Ok(row)
}

/// 部分更新（None 不修改）。返回更新后的记录；目标不存在或已删除返回 NotFound。
///
/// diary_date 采用「set 标志 + 值」双参数：`diary_date_set=false` 表示不修改，
/// `true` 时应用 `diary_date`（可为 NULL 表示清空，供前端传空串）。
pub async fn update_photo(
    pool: &PgPool,
    id: i64,
    title: Option<&str>,
    description: Option<&str>,
    diary_date_set: bool,
    diary_date: Option<NaiveDate>,
    sort_order: Option<i32>,
    status: Option<&str>,
) -> Result<CyberpunkPhoto, AppError> {
    let row = sqlx::query_as::<_, CyberpunkPhoto>(
        r#"
        UPDATE cyberpunk_photos SET
            title       = COALESCE($2, title),
            description = COALESCE($3, description),
            diary_date  = CASE WHEN $4::bool THEN $5::date ELSE diary_date END,
            sort_order  = COALESCE($6, sort_order),
            status      = COALESCE($7, status)
        WHERE id = $1 AND status != 'deleted'
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(title)
    .bind(description)
    .bind(diary_date_set)
    .bind(diary_date)
    .bind(sort_order)
    .bind(status)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("photo not found".to_string()))?;
    Ok(row)
}

/// 软删（COS 对象保留）。返回是否命中。
pub async fn soft_delete(pool: &PgPool, id: i64) -> Result<bool, AppError> {
    let result = sqlx::query(
        "UPDATE cyberpunk_photos SET status = 'deleted' WHERE id = $1 AND status != 'deleted'",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(result.rows_affected() > 0)
}

/// 直传注册：按 id 查库无意义，直接以完整字段入库（幂等，复用 insert 的
/// ON CONFLICT (cos_key) DO UPDATE 语义）
pub async fn register_photo(
    pool: &PgPool,
    photo: &CyberpunkPhoto,
) -> Result<CyberpunkPhoto, AppError> {
    insert_photo(pool, photo).await
}
