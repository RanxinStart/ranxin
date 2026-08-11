use sqlx::{PgPool, Row};

use crate::error::AppError;
use crate::modules::category::model::CategoryEntry;

/// 列出所有分类（含 doc_count）
pub async fn list_categories(pool: &PgPool) -> Result<Vec<CategoryEntry>, AppError> {
    let rows = sqlx::query(
        "SELECT c.slug, c.title, c.icon, c.description, c.dir_path, COUNT(d.id)::bigint AS doc_count \
         FROM categories c \
         LEFT JOIN docs d ON d.category = c.slug \
         GROUP BY c.slug, c.title, c.icon, c.description, c.dir_path \
         ORDER BY c.slug",
    )
    .fetch_all(pool)
    .await?;

    let mut cats = Vec::with_capacity(rows.len());
    for row in rows {
        cats.push(CategoryEntry {
            slug: row.get(0),
            title: row.get(1),
            icon: row.get(2),
            description: row.get(3),
            dir_path: row.get(4),
            doc_count: row.get(5),
        });
    }
    Ok(cats)
}

/// 创建分类（DB 为 SSOT）
pub async fn create_category(pool: &PgPool, cat: &CategoryEntry) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO categories (slug, title, icon, description, dir_path) \
         VALUES ($1, $2, $3, $4, $5) \
         ON CONFLICT (slug) DO NOTHING",
    )
    .bind(&cat.slug)
    .bind(&cat.title)
    .bind(&cat.icon)
    .bind(&cat.description)
    .bind(&cat.dir_path)
    .execute(pool)
    .await?;
    Ok(())
}

/// 列出所有分类（不含 doc_count，用于导出）
pub async fn list_all_for_export(pool: &PgPool) -> Result<Vec<CategoryEntry>, AppError> {
    let rows = sqlx::query(
        "SELECT slug, title, icon, description, dir_path, 0::bigint FROM categories ORDER BY slug",
    )
    .fetch_all(pool)
    .await?;

    let mut cats = Vec::with_capacity(rows.len());
    for row in rows {
        cats.push(CategoryEntry {
            slug: row.get(0),
            title: row.get(1),
            icon: row.get(2),
            description: row.get(3),
            dir_path: row.get(4),
            doc_count: 0,
        });
    }
    Ok(cats)
}
