use std::sync::Mutex;

use rusqlite::Connection;

use crate::error::AppError;
use crate::models::{CategoryEntry, DocEntry};
use crate::services::scanner;

/// Sync the filesystem docs/ into SQLite for fast queries.
pub fn sync_to_db(conn: &Mutex<Connection>, docs_dir: &str) -> Result<(Vec<CategoryEntry>, Vec<DocEntry>), AppError> {
    // File I/O happens outside the lock
    let (categories, docs) = scanner::scan_all(docs_dir)?;

    // Only hold write lock for DB mutations
    let conn = conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    conn.execute("DELETE FROM docs", [])?;
    conn.execute("DELETE FROM categories", [])?;

    for cat in &categories {
        conn.execute(
            "INSERT INTO categories (slug, title, icon, description, dir_path) VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![cat.slug, cat.title, cat.icon, cat.description, cat.dir_path],
        )?;
    }

    for doc in &docs {
        let tags_json = serde_json::to_string(&doc.tags).unwrap_or_default();
        conn.execute(
            "INSERT INTO docs (slug, title, date, tags, category, cover, summary, status, file_path) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            rusqlite::params![doc.slug, doc.title, doc.date, tags_json, doc.category, doc.cover, doc.summary, doc.status, doc.file_path],
        )?;
    }

    Ok((categories, docs))
}

/// List docs from DB with optional filters.
pub fn list_docs(
    conn: &Mutex<Connection>,
    category: Option<&str>,
    status: Option<&str>,
    query: Option<&str>,
) -> Result<Vec<DocEntry>, AppError> {
    let conn = conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    let mut sql = "SELECT slug, title, date, tags, category, cover, summary, status, file_path FROM docs WHERE 1=1".to_string();
    let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();

    if let Some(cat) = category {
        sql.push_str(" AND category = ?");
        params.push(Box::new(cat.to_string()));
    }
    if let Some(st) = status {
        sql.push_str(" AND status = ?");
        params.push(Box::new(st.to_string()));
    }
    if let Some(q) = query {
        sql.push_str(" AND (title LIKE ? OR slug LIKE ? OR summary LIKE ?)");
        let like = format!("%{}%", q);
        params.push(Box::new(like.clone()));
        params.push(Box::new(like.clone()));
        params.push(Box::new(like));
    }

    sql.push_str(" ORDER BY date DESC");

    let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|p| p.as_ref()).collect();

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(param_refs.as_slice(), |row| {
        let tags_str: String = row.get(3)?;
        let tags: Vec<String> = serde_json::from_str(&tags_str).unwrap_or_default();
        Ok(DocEntry {
            slug: row.get(0)?,
            title: row.get(1)?,
            date: row.get(2)?,
            tags,
            category: row.get(4)?,
            cover: row.get(5)?,
            summary: row.get(6)?,
            status: row.get(7)?,
            file_path: row.get(8)?,
        })
    })?;

    let mut docs = Vec::new();
    for row in rows {
        docs.push(row?);
    }
    Ok(docs)
}

/// List categories from DB.
pub fn list_categories(conn: &Mutex<Connection>) -> Result<Vec<CategoryEntry>, AppError> {
    let conn = conn.lock().map_err(|e| AppError::Internal(e.to_string()))?;

    let mut stmt = conn.prepare(
        "SELECT c.slug, c.title, c.icon, c.description, c.dir_path, COUNT(d.id) as doc_count
         FROM categories c
         LEFT JOIN docs d ON d.category = c.slug
         GROUP BY c.slug
         ORDER BY c.slug",
    )?;

    let rows = stmt.query_map([], |row| {
        Ok(CategoryEntry {
            slug: row.get(0)?,
            title: row.get(1)?,
            icon: row.get(2)?,
            description: row.get(3)?,
            dir_path: row.get(4)?,
            doc_count: row.get(5)?,
        })
    })?;

    let mut cats = Vec::new();
    for row in rows {
        cats.push(row?);
    }
    Ok(cats)
}
