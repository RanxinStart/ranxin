use sqlx::{PgPool, QueryBuilder, Row};

use crate::error::AppError;
use crate::models::{CategoryEntry, DocEntry};
use crate::services::scanner;

/// 列表查询参数
pub struct ListParams<'a> {
    pub category: Option<&'a str>,
    pub status: Option<&'a str>,
    pub query: Option<&'a str>,
}

/// 列表查询（含 content，因为 DocEntry 结构统一）。
pub async fn list_docs(pool: &PgPool, params: ListParams<'_>) -> Result<Vec<DocEntry>, AppError> {
    let mut qb: QueryBuilder<'_, sqlx::Postgres> = QueryBuilder::new(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version FROM docs WHERE 1=1",
    );
    if let Some(c) = params.category {
        qb.push(" AND category = ").push_bind(c.to_string());
    }
    if let Some(s) = params.status {
        qb.push(" AND status = ").push_bind(s.to_string());
    }
    if let Some(q) = params.query {
        let like = format!("%{}%", q);
        qb.push(" AND (title LIKE ")
            .push_bind(like.clone())
            .push(" OR slug LIKE ")
            .push_bind(like.clone())
            .push(" OR summary LIKE ")
            .push_bind(like)
            .push(")");
    }
    qb.push(" ORDER BY date DESC");

    let rows = qb.build().fetch_all(pool).await?;

    let mut docs = Vec::with_capacity(rows.len());
    for row in rows {
        docs.push(row_to_doc(row)?);
    }
    Ok(docs)
}

/// 按 slug 获取单篇文档（含 content）
pub async fn get_doc_by_slug(pool: &PgPool, slug: &str) -> Result<DocEntry, AppError> {
    let row = sqlx::query(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version \
         FROM docs WHERE slug = $1",
    )
    .bind(slug)
    .fetch_optional(pool)
    .await?;

    match row {
        Some(r) => Ok(row_to_doc(r)?),
        None => Err(AppError::NotFound(format!("Document '{}' not found", slug))),
    }
}

/// 创建文档（DB 为 SSOT）
pub async fn create_doc(pool: &PgPool, doc: &DocEntry) -> Result<(), AppError> {
    let tags_json = serde_json::to_value(&doc.tags).unwrap_or(serde_json::Value::Array(vec![]));
    sqlx::query(
        "INSERT INTO docs (slug, title, date, tags, category, cover, summary, status, file_path, content, version) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 1) \
         ON CONFLICT (slug) DO NOTHING",
    )
    .bind(&doc.slug)
    .bind(&doc.title)
    .bind(&doc.date)
    .bind(tags_json)
    .bind(&doc.category)
    .bind(&doc.cover)
    .bind(&doc.summary)
    .bind(&doc.status)
    .bind(&doc.file_path)
    .bind(&doc.content)
    .execute(pool)
    .await?;
    Ok(())
}

/// 更新文档（乐观锁，version 自增）
///
/// 返回更新后的 DocEntry；若 slug 不存在或 version 不匹配则报错。
pub async fn update_doc(
    pool: &PgPool,
    slug: &str,
    title: &str,
    date: &str,
    category: &str,
    tags: &[String],
    summary: &str,
    status: &str,
    content: &str,
    expected_version: Option<i32>,
) -> Result<DocEntry, AppError> {
    let tags_json = serde_json::to_value(tags).unwrap_or(serde_json::Value::Array(vec![]));

    let row = if let Some(v) = expected_version {
        sqlx::query(
            "UPDATE docs SET title=$1, date=$2, category=$3, tags=$4, summary=$5, status=$6, content=$7, version=version+1 \
             WHERE slug=$8 AND version=$9 \
             RETURNING slug, title, date, tags, category, cover, summary, status, file_path, content, version",
        )
        .bind(title)
        .bind(date)
        .bind(category)
        .bind(tags_json)
        .bind(summary)
        .bind(status)
        .bind(content)
        .bind(slug)
        .bind(v)
        .fetch_optional(pool)
        .await?
    } else {
        sqlx::query(
            "UPDATE docs SET title=$1, date=$2, category=$3, tags=$4, summary=$5, status=$6, content=$7, version=version+1 \
             WHERE slug=$8 \
             RETURNING slug, title, date, tags, category, cover, summary, status, file_path, content, version",
        )
        .bind(title)
        .bind(date)
        .bind(category)
        .bind(tags_json)
        .bind(summary)
        .bind(status)
        .bind(content)
        .bind(slug)
        .fetch_optional(pool)
        .await?
    };

    match row {
        Some(r) => Ok(row_to_doc(r)?),
        None => {
            // 区分是 slug 不存在还是 version 不匹配
            let exists: Option<i64> = sqlx::query_scalar("SELECT 1 FROM docs WHERE slug=$1")
                .bind(slug)
                .fetch_optional(pool)
                .await?;
            if exists.is_none() {
                Err(AppError::NotFound(format!("Document '{}' not found", slug)))
            } else {
                Err(AppError::BadRequest("version mismatch (concurrent update)".to_string()))
            }
        }
    }
}

/// 删除文档
pub async fn delete_doc(pool: &PgPool, slug: &str) -> Result<(), AppError> {
    let affected = sqlx::query("DELETE FROM docs WHERE slug=$1")
        .bind(slug)
        .execute(pool)
        .await?
        .rows_affected();
    if affected == 0 {
        return Err(AppError::NotFound(format!("Document '{}' not found", slug)));
    }
    Ok(())
}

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

/// 一次性数据迁移：从 docs_dir 扫描所有 markdown 文件并批量写入 DB。
///
/// 仅在 docs 表为空时调用。迁移完成后由调用方决定是否删除磁盘上的 index.md。
pub async fn migrate_from_filesystem(pool: &PgPool, docs_dir: &str) -> Result<(usize, usize), AppError> {
    let (categories, docs) = scanner::scan_all_for_migration(docs_dir)?;
    let cat_count = categories.len();
    let doc_count = docs.len();

    log::info!(
        "Migrating from filesystem: {} categories, {} docs",
        cat_count,
        doc_count
    );

    for cat in &categories {
        create_category(pool, cat).await?;
    }

    for doc in &docs {
        create_doc(pool, doc).await?;
    }

    log::info!("Migration complete: {} categories, {} docs imported", cat_count, doc_count);
    Ok((cat_count, doc_count))
}

/// 行 → DocEntry
fn row_to_doc(row: sqlx::postgres::PgRow) -> Result<DocEntry, AppError> {
    let tags_json: serde_json::Value = row.try_get(3).map_err(AppError::from)?;
    let tags: Vec<String> = serde_json::from_value(tags_json).unwrap_or_default();
    Ok(DocEntry {
        slug: row.try_get(0)?,
        title: row.try_get(1)?,
        date: row.try_get(2)?,
        tags,
        category: row.try_get(4)?,
        cover: row.try_get(5)?,
        summary: row.try_get(6)?,
        status: row.try_get(7)?,
        file_path: row.try_get(8)?,
        content: row.try_get(9)?,
        version: row.try_get(10)?,
    })
}

/// 列出所有文档（含 content，用于导出）
pub async fn list_all_docs_for_export(pool: &PgPool) -> Result<Vec<DocEntry>, AppError> {
    let rows = sqlx::query(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version \
         FROM docs ORDER BY slug",
    )
    .fetch_all(pool)
    .await?;

    let mut docs = Vec::with_capacity(rows.len());
    for row in rows {
        docs.push(row_to_doc(row)?);
    }
    Ok(docs)
}

/// 列出所有分类（不含 doc_count，用于导出）
pub async fn list_all_categories_for_export(pool: &PgPool) -> Result<Vec<CategoryEntry>, AppError> {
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
