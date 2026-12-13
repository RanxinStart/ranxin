use sqlx::{PgPool, QueryBuilder, Row};

use crate::error::AppError;
use crate::modules::category::service::create_category;
use crate::modules::doc::model::DocEntry;
use crate::modules::doc::scanner;

use super::model::{AuditLog, DocVersionDetail, DocVersionSummary, ListParams};

/// 列表查询（含 content，因为 DocEntry 结构统一）。
pub async fn list_docs(pool: &PgPool, params: ListParams<'_>) -> Result<Vec<DocEntry>, AppError> {
    let mut qb: QueryBuilder<'_, sqlx::Postgres> = QueryBuilder::new(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version FROM docs WHERE 1=1 AND deleted_at IS NULL",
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
         FROM docs WHERE slug = $1 AND deleted_at IS NULL",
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

/// 写入审计日志（共享内部帮助函数）
pub async fn record_audit(
    pool: &PgPool,
    doc_slug: &str,
    doc_title: &str,
    action: &str,
    actor: &str,
    version: Option<i32>,
    description: Option<&str>,
) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO doc_audit_logs (doc_slug, doc_title, action, actor, version, description) \
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(doc_slug)
    .bind(doc_title)
    .bind(action)
    .bind(actor)
    .bind(version)
    // description 列为 NOT NULL DEFAULT ''，DEFAULT 仅在缺省时生效，显式绑定 NULL 会违反约束
    .bind(description.unwrap_or(""))
    .execute(pool)
    .await?;
    Ok(())
}

/// 软删除文档：保存当前快照到 doc_versions，再标记 deleted_at。
///
/// 删除后文档对列表/详情不可见，可通过回收站还原。
pub async fn delete_doc(pool: &PgPool, slug: &str, actor: &str) -> Result<(), AppError> {
    // 1. 取当前 doc（未删除），保存快照
    let current = get_doc_by_slug(pool, slug).await?;
    save_version_snapshot(pool, &current, actor).await?;

    // 2. 软删除：deleted_at=NOW(), version+1
    let affected = sqlx::query("UPDATE docs SET deleted_at=NOW(), version=version+1 WHERE slug=$1 AND deleted_at IS NULL")
        .bind(slug)
        .execute(pool)
        .await?
        .rows_affected();
    if affected == 0 {
        return Err(AppError::NotFound(format!("Document '{}' not found", slug)));
    }

    // 3. 审计
    record_audit(pool, slug, &current.title, "delete", actor, Some(current.version + 1), Some("soft deleted")).await?;
    Ok(())
}

/// 列出回收站（已软删除）中的文档。
pub async fn list_deleted_docs(pool: &PgPool) -> Result<Vec<DocEntry>, AppError> {
    let rows = sqlx::query(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version \
         FROM docs WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC",
    )
    .fetch_all(pool)
    .await?;

    let mut docs = Vec::with_capacity(rows.len());
    for row in rows {
        docs.push(row_to_doc(row)?);
    }
    Ok(docs)
}

/// 按 slug 获取已软删除文档的完整内容（回收站预览用）。
///
/// 普通详情接口 `get_doc_by_slug` 过滤软删文档，预览需要专用读取路径。
pub async fn get_deleted_doc_by_slug(pool: &PgPool, slug: &str) -> Result<DocEntry, AppError> {
    let row = sqlx::query(
        "SELECT slug, title, date, tags, category, cover, summary, status, file_path, content, version \
         FROM docs WHERE slug = $1 AND deleted_at IS NOT NULL",
    )
    .bind(slug)
    .fetch_optional(pool)
    .await?;

    match row {
        Some(r) => Ok(row_to_doc(r)?),
        None => Err(AppError::NotFound(format!("Document '{}' not found in recycle bin", slug))),
    }
}

/// 从回收站还原文档：清除 deleted_at，version+1。
pub async fn restore_doc(pool: &PgPool, slug: &str, actor: &str) -> Result<DocEntry, AppError> {
    let row = sqlx::query(
        "UPDATE docs SET deleted_at=NULL, version=version+1 WHERE slug=$1 AND deleted_at IS NOT NULL \
         RETURNING slug, title, date, tags, category, cover, summary, status, file_path, content, version",
    )
    .bind(slug)
    .fetch_optional(pool)
    .await?;

    let doc = match row {
        Some(r) => row_to_doc(r)?,
        None => return Err(AppError::NotFound(format!("Document '{}' not found in recycle bin", slug))),
    };

    record_audit(pool, slug, &doc.title, "restore", actor, Some(doc.version), None).await?;
    Ok(doc)
}

/// 物理删除文档及其版本快照、审计日志（事务包裹）。
pub async fn purge_doc(pool: &PgPool, slug: &str) -> Result<(), AppError> {
    let mut tx = pool.begin().await?;

    sqlx::query("DELETE FROM doc_versions WHERE doc_slug=$1")
        .bind(slug)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM doc_audit_logs WHERE doc_slug=$1")
        .bind(slug)
        .execute(&mut *tx)
        .await?;
    let affected = sqlx::query("DELETE FROM docs WHERE slug=$1")
        .bind(slug)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if affected == 0 {
        return Err(AppError::NotFound(format!("Document '{}' not found", slug)));
    }

    tx.commit().await?;
    Ok(())
}

/// 批量物理删除（回收站全选），返回实际删除数量。
pub async fn batch_purge_docs(pool: &PgPool, slugs: &[&str]) -> Result<usize, AppError> {
    let mut count = 0usize;
    for s in slugs {
        if purge_doc(pool, s).await.is_ok() {
            count += 1;
        }
    }
    Ok(count)
}

/// 保存当前 doc 的完整内容快照到 doc_versions（version 用 doc.version 当前值）。
pub async fn save_version_snapshot(pool: &PgPool, doc: &DocEntry, actor: &str) -> Result<(), AppError> {
    let tags_json = serde_json::to_value(&doc.tags).unwrap_or(serde_json::Value::Array(vec![]));
    sqlx::query(
        "INSERT INTO doc_versions (doc_slug, version, title, category, summary, tags, status, content, actor) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
         ON CONFLICT (doc_slug, version) DO NOTHING",
    )
    .bind(&doc.slug)
    .bind(doc.version)
    .bind(&doc.title)
    .bind(&doc.category)
    .bind(&doc.summary)
    .bind(tags_json)
    .bind(&doc.status)
    .bind(&doc.content)
    .bind(actor)
    .execute(pool)
    .await?;
    Ok(())
}

/// 清理超过 max_versions 的最旧版本（按 version 排序保留最近 N 个）。
pub async fn cleanup_old_versions(pool: &PgPool, slug: &str, max_versions: i32) -> Result<(), AppError> {
    sqlx::query(
        "DELETE FROM doc_versions WHERE doc_slug=$1 AND version NOT IN (\
            SELECT version FROM doc_versions WHERE doc_slug=$1 ORDER BY version DESC LIMIT $2\
        )",
    )
    .bind(slug)
    .bind(max_versions)
    .execute(pool)
    .await?;
    Ok(())
}

/// 列出文档版本快照（不含 content）。
pub async fn list_versions(pool: &PgPool, slug: &str, limit: Option<i64>) -> Result<Vec<DocVersionSummary>, AppError> {
    let limit = limit.unwrap_or(50).clamp(1, 200);
    let rows = sqlx::query(
        "SELECT version, title, category, summary, status, actor, created_at \
         FROM doc_versions WHERE doc_slug=$1 ORDER BY version DESC LIMIT $2",
    )
    .bind(slug)
    .bind(limit)
    .fetch_all(pool)
    .await?;

    let mut versions = Vec::with_capacity(rows.len());
    for row in rows {
        versions.push(DocVersionSummary {
            version: row.try_get(0)?,
            title: row.try_get(1)?,
            category: row.try_get(2)?,
            summary: row.try_get(3)?,
            status: row.try_get(4)?,
            actor: row.try_get(5)?,
            created_at: row.try_get(6)?,
        });
    }
    Ok(versions)
}

/// 读取指定版本的完整快照（含 content），用于操作日志查看与回滚前预览。
pub async fn get_version_detail(
    pool: &PgPool,
    slug: &str,
    version: i32,
) -> Result<DocVersionDetail, AppError> {
    let row = sqlx::query(
        "SELECT version, title, category, summary, status, tags, content, actor, created_at \
         FROM doc_versions WHERE doc_slug=$1 AND version=$2",
    )
    .bind(slug)
    .bind(version)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| {
        AppError::NotFound(format!("Version {} not found for doc '{}'", version, slug))
    })?;

    let tags_json: serde_json::Value = row.try_get(5).map_err(AppError::from)?;
    Ok(DocVersionDetail {
        version: row.try_get(0)?,
        title: row.try_get(1)?,
        category: row.try_get(2)?,
        summary: row.try_get(3)?,
        status: row.try_get(4)?,
        tags: serde_json::from_value(tags_json).unwrap_or_default(),
        content: row.try_get(6)?,
        actor: row.try_get(7)?,
        created_at: row.try_get(8)?,
    })
}

/// 读取指定版本的元数据（title/category/summary/tags/status），供回滚组装。
pub async fn get_version_meta(
    pool: &PgPool,
    slug: &str,
    version: i32,
) -> Result<(String, String, String, Vec<String>, String), AppError> {
    let row = sqlx::query(
        "SELECT title, category, summary, tags, status FROM doc_versions WHERE doc_slug=$1 AND version=$2",
    )
    .bind(slug)
    .bind(version)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| {
        AppError::NotFound(format!("Version {} not found for doc '{}'", version, slug))
    })?;

    let tags_json: serde_json::Value = row.try_get(3).map_err(AppError::from)?;
    let tags: Vec<String> = serde_json::from_value(tags_json).unwrap_or_default();
    Ok((
        row.try_get(0)?,
        row.try_get(1)?,
        row.try_get(2)?,
        tags,
        row.try_get(4)?,
    ))
}

/// 回滚到指定版本：先保存当前快照，再用目标版本内容覆盖写入 docs（version+1）。
///
/// 元数据（title/category/summary/tags/status）由调用方从目标版本读取传入，
/// content 在函数内部从 doc_versions 读取。
pub async fn rollback_to_version(
    pool: &PgPool,
    slug: &str,
    target_version: i32,
    actor: &str,
    title: &str,
    category: &str,
    summary: &str,
    tags: &[String],
    status: &str,
) -> Result<DocEntry, AppError> {
    // 1. 保存当前 doc 快照
    let current = get_doc_by_slug(pool, slug).await?;
    save_version_snapshot(pool, &current, actor).await?;

    // 2. 读取目标版本 content
    let content: String = sqlx::query_scalar("SELECT content FROM doc_versions WHERE doc_slug=$1 AND version=$2")
        .bind(slug)
        .bind(target_version)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| {
            AppError::NotFound(format!("Version {} content not found for doc '{}'", target_version, slug))
        })?;

    // 3. 覆盖写入 docs（保留 date/cover/file_path 不变，version+1）
    let tags_json = serde_json::to_value(tags).unwrap_or(serde_json::Value::Array(vec![]));
    let row = sqlx::query(
        "UPDATE docs SET title=$1, category=$2, summary=$3, tags=$4, status=$5, content=$6, version=version+1 \
         WHERE slug=$7 AND deleted_at IS NULL \
         RETURNING slug, title, date, tags, category, cover, summary, status, file_path, content, version",
    )
    .bind(title)
    .bind(category)
    .bind(summary)
    .bind(tags_json)
    .bind(status)
    .bind(content)
    .bind(slug)
    .fetch_optional(pool)
    .await?;

    let updated = match row {
        Some(r) => row_to_doc(r)?,
        None => return Err(AppError::NotFound(format!("Document '{}' not found", slug))),
    };

    // 4. 审计
    record_audit(
        pool,
        slug,
        &updated.title,
        "rollback",
        actor,
        Some(updated.version),
        Some(&format!("rolled back to version {}", target_version)),
    )
    .await?;

    Ok(updated)
}

/// 分页查询操作审计日志，按 created_at DESC。
pub async fn list_audit_logs(
    pool: &PgPool,
    slug: Option<&str>,
    limit: i64,
    offset: i64,
) -> Result<Vec<AuditLog>, AppError> {
    let limit = limit.clamp(1, 200);
    let offset = offset.max(0);

    let rows = if let Some(s) = slug {
        sqlx::query(
            "SELECT doc_slug, doc_title, action, actor, version, description, created_at \
             FROM doc_audit_logs WHERE doc_slug=$1 ORDER BY created_at DESC LIMIT $2 OFFSET $3",
        )
        .bind(s.to_string())
        .bind(limit)
        .bind(offset)
        .fetch_all(pool)
        .await?
    } else {
        sqlx::query(
            "SELECT doc_slug, doc_title, action, actor, version, description, created_at \
             FROM doc_audit_logs ORDER BY created_at DESC LIMIT $1 OFFSET $2",
        )
        .bind(limit)
        .bind(offset)
        .fetch_all(pool)
        .await?
    };

    let mut logs = Vec::with_capacity(rows.len());
    for row in rows {
        logs.push(AuditLog {
            doc_slug: row.try_get(0)?,
            doc_title: row.try_get(1)?,
            action: row.try_get(2)?,
            actor: row.try_get(3)?,
            version: row.try_get(4)?,
            description: row.try_get(5)?,
            created_at: row.try_get(6)?,
        });
    }
    Ok(logs)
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
pub async fn list_all_for_export(pool: &PgPool) -> Result<Vec<DocEntry>, AppError> {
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
