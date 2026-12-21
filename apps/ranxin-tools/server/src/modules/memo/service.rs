use super::model::*;
use crate::error::AppError;
use sqlx::PgPool;
use uuid::Uuid;

const COLUMNS: &str = "id, title, content, created_at, updated_at";

/// 内容必填且去空白；空白内容视为无效请求
fn normalize_content(raw: &str) -> Result<String, AppError> {
    let content = raw.trim().to_string();
    if content.is_empty() {
        return Err(AppError::BadRequest("content is required".into()));
    }
    Ok(content)
}

/// 标题可选，缺失或纯空白统一存为空串
fn normalize_title(raw: Option<String>) -> String {
    raw.unwrap_or_default().trim().to_string()
}

pub async fn list_memos(pool: &PgPool) -> Result<Vec<Memo>, AppError> {
    let items = sqlx::query_as::<_, Memo>(&format!(
        "SELECT {COLUMNS} FROM memos ORDER BY created_at DESC"
    ))
    .fetch_all(pool)
    .await?;
    Ok(items)
}

pub async fn create_memo(pool: &PgPool, req: CreateMemoReq) -> Result<Memo, AppError> {
    let content = normalize_content(&req.content)?;
    let title = normalize_title(req.title);
    let item = sqlx::query_as::<_, Memo>(&format!(
        "INSERT INTO memos (title, content) VALUES ($1, $2) RETURNING {COLUMNS}"
    ))
    .bind(title)
    .bind(content)
    .fetch_one(pool)
    .await?;
    Ok(item)
}

pub async fn update_memo(pool: &PgPool, id: Uuid, req: UpdateMemoReq) -> Result<Memo, AppError> {
    let content = normalize_content(&req.content)?;
    let title = normalize_title(req.title);
    let updated = sqlx::query_as::<_, Memo>(&format!(
        "UPDATE memos SET title = $1, content = $2, updated_at = NOW() WHERE id = $3 RETURNING {COLUMNS}"
    ))
    .bind(title)
    .bind(content)
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("Memo not found".to_string()))?;
    Ok(updated)
}

pub async fn delete_memo(pool: &PgPool, id: Uuid) -> Result<(), AppError> {
    sqlx::query("DELETE FROM memos WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{normalize_content, normalize_title};

    #[test]
    fn content_rejects_empty_and_whitespace() {
        assert!(normalize_content("").is_err());
        assert!(normalize_content("   \n\t ").is_err());
    }

    #[test]
    fn content_is_trimmed() {
        assert_eq!(normalize_content("  待办事项  ").unwrap(), "待办事项");
    }

    #[test]
    fn title_defaults_to_empty_when_missing_or_blank() {
        assert_eq!(normalize_title(None), "");
        assert_eq!(normalize_title(Some("  ".into())), "");
        assert_eq!(normalize_title(Some("  周报 ".into())), "周报");
    }
}
