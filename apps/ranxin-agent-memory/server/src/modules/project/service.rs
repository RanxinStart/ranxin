use super::model::{
    Chunk, DocumentDetail, DocumentSummary, Project, SearchRequest, UploadDocument,
};
use crate::{
    error::AppError,
    modules::memory::{
        model::{Memory, MemoryFilter, Page},
        service as memory,
    },
    state::AppState,
};
use axum::http::StatusCode;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

const PROJECT_FIELDS: &str = "id, name, COALESCE(description, '') AS description, COALESCE(config, '{}'::jsonb) AS config, created_at";

pub fn validate_name(name: &str) -> Result<(), AppError> {
    if name.trim().is_empty() || name.chars().count() > 255 {
        return Err(AppError::bad_request(
            "name must contain between 1 and 255 characters",
        ));
    }
    Ok(())
}

pub async fn ensure_project(pool: &PgPool, name: &str) -> Result<Project, AppError> {
    project_by_name(pool, name, "", false).await
}

pub async fn create(pool: &PgPool, name: &str, description: &str) -> Result<Project, AppError> {
    project_by_name(pool, name.trim(), description, true).await
}

async fn project_by_name(
    pool: &PgPool,
    name: &str,
    description: &str,
    reject_existing: bool,
) -> Result<Project, AppError> {
    validate_name(name)?;
    let mut tx = pool.begin().await?;
    // The legacy schema has no unique project-name constraint.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(name)
        .execute(&mut *tx)
        .await?;
    let existing = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_FIELDS} FROM projects WHERE name = $1 ORDER BY created_at LIMIT 1"
    ))
    .bind(name)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(project) = existing {
        if reject_existing {
            return Err(AppError::new(
                StatusCode::CONFLICT,
                format!("Project '{name}' already exists"),
            ));
        }
        tx.commit().await?;
        return Ok(project);
    }
    let project = sqlx::query_as::<_, Project>(&format!(
        "INSERT INTO projects (name, description) VALUES ($1, $2) RETURNING {PROJECT_FIELDS}"
    ))
    .bind(name)
    .bind(description)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(project)
}

pub async fn list(pool: &PgPool, limit: i64, offset: i64) -> Result<Page<Project>, AppError> {
    memory::validate_page(limit, offset)?;
    let list = sqlx::query_as::<_, Project>(&format!(
        "SELECT {PROJECT_FIELDS} FROM projects ORDER BY created_at DESC LIMIT $1 OFFSET $2"
    ))
    .bind(limit)
    .bind(offset)
    .fetch_all(pool)
    .await?;
    let total = sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM projects")
        .fetch_one(pool)
        .await?;
    Ok(Page::new(list, total, limit, offset))
}

fn heading(line: &str) -> Option<(usize, &str)> {
    let count = line.bytes().take_while(|b| *b == b'#').count();
    if !(1..=6).contains(&count) {
        return None;
    }
    let rest = &line[count..];
    if !rest.chars().next().is_some_and(char::is_whitespace) {
        return None;
    }
    let text = rest.trim_start_matches(char::is_whitespace);
    (!text.is_empty()).then_some((count, text))
}

pub fn chunk_markdown(text: &str, max_chunk_size: usize) -> Vec<Chunk> {
    fn flush(
        lines: &mut Vec<&str>,
        size: &mut usize,
        current_heading: &str,
        result: &mut Vec<Chunk>,
    ) {
        let content = lines.join("\n").trim().to_owned();
        if !content.is_empty() {
            result.push(Chunk {
                content,
                heading: current_heading.to_owned(),
            });
        }
        lines.clear();
        *size = 0;
    }
    let mut result = Vec::new();
    let mut lines = Vec::new();
    let mut size = 0;
    let mut stack: Vec<(usize, &str)> = Vec::new();
    let mut current_heading = String::new();
    for line in text.split('\n') {
        if let Some((level, text)) = heading(line) {
            flush(&mut lines, &mut size, &current_heading, &mut result);
            while stack.last().is_some_and(|(previous, _)| *previous >= level) {
                stack.pop();
            }
            stack.push((level, text));
            current_heading = stack
                .iter()
                .map(|(_, text)| *text)
                .collect::<Vec<_>>()
                .join(" > ");
        } else if size + line.chars().count() > max_chunk_size && !lines.is_empty() {
            flush(&mut lines, &mut size, &current_heading, &mut result);
        }
        lines.push(line);
        size += line.chars().count();
    }
    flush(&mut lines, &mut size, &current_heading, &mut result);
    result
}

pub async fn upload(
    state: &AppState,
    project_name: &str,
    input: UploadDocument,
    label: &str,
) -> Result<Value, AppError> {
    memory::validate_content(&input.content, "content")?;
    let project = ensure_project(&state.pool, project_name).await?;
    let mut chunks = chunk_markdown(&input.content, 2000);
    if chunks.is_empty() {
        chunks.push(Chunk {
            content: input.content.trim().to_owned(),
            heading: String::new(),
        });
    }
    let vectors =
        memory::embeddings(state, chunks.iter().map(|c| c.content.clone()).collect()).await?;
    let doc_id = Uuid::new_v4();
    let mut tx = state.pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(project_name)
        .execute(&mut *tx)
        .await?;
    let present =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS(SELECT 1 FROM projects WHERE id=$1)")
            .bind(project.id)
            .fetch_one(&mut *tx)
            .await?;
    if !present {
        return Err(AppError::not_found("Project not found"));
    }
    let mut stored = Vec::with_capacity(chunks.len());
    for (index, (chunk, vector)) in chunks.into_iter().zip(vectors).enumerate() {
        let hash = format!("{:x}", Sha256::digest(chunk.content.as_bytes()));
        let mut metadata = input.metadata.clone();
        metadata.insert("parent_doc_id".to_owned(), json!(doc_id));
        metadata.insert("chunk_index".to_owned(), json!(index));
        metadata.insert(
            "title".to_owned(),
            json!(if input.title.is_empty() {
                "Untitled"
            } else {
                &input.title
            }),
        );
        metadata.insert("heading".to_owned(), json!(chunk.heading));
        metadata.insert("status".to_owned(), json!("active"));
        let existing = sqlx::query_scalar::<_, Uuid>(
            "SELECT id FROM memories WHERE content_hash=$1 AND project_id=$2 LIMIT 1 FOR UPDATE",
        )
        .bind(&hash)
        .bind(project.id)
        .fetch_optional(&mut *tx)
        .await?;
        let vector = memory::vector_literal(&vector)?;
        let metadata = Value::Object(metadata);
        let id = if let Some(id) = existing {
            sqlx::query("UPDATE memories SET content=$1, vector=$2::vector, metadata=$3, summary=NULL, created_at=NOW() WHERE id=$4")
                .bind(&chunk.content).bind(vector).bind(metadata).bind(id).execute(&mut *tx).await?;
            id
        } else {
            sqlx::query_scalar::<_, Uuid>("INSERT INTO memories (project_name, content, vector, metadata, client_name, api_key_label, memory_kind, project_id, source, content_hash) VALUES ($1,$2,$3::vector,$4,'',$5,'project_chunk',$6,'upload',$7) RETURNING id")
                .bind(project_name).bind(&chunk.content).bind(vector).bind(metadata).bind(label).bind(project.id).bind(hash).fetch_one(&mut *tx).await?
        };
        stored.push(json!({"id":id,"index":index}));
    }
    tx.commit().await?;
    Ok(json!({"doc_id":doc_id,"chunks":stored}))
}

fn document_conditions(q: &mut QueryBuilder<'_, Postgres>, id: Uuid, status: Option<&str>) {
    q.push(" WHERE project_id = ")
        .push_bind(id)
        .push(" AND memory_kind = 'project_chunk' AND metadata->>'parent_doc_id' IS NOT NULL");
    match status.filter(|s| !s.is_empty()) {
        Some("all") | None => {}
        Some("active") => {
            q.push(" AND (metadata->>'status' IS NULL OR metadata->>'status'='active')");
        }
        Some(status) => {
            q.push(" AND metadata->>'status' = ")
                .push_bind(status.to_owned());
        }
    }
}

pub async fn documents(
    pool: &PgPool,
    name: &str,
    limit: i64,
    offset: i64,
    status: Option<&str>,
) -> Result<Value, AppError> {
    memory::validate_page(limit, offset)?;
    let project = ensure_project(pool, name).await?;
    let mut q = QueryBuilder::<Postgres>::new("SELECT metadata->>'parent_doc_id' AS doc_id, metadata->>'title' AS title, metadata->>'status' AS status, COUNT(*) AS chunk_count, MAX(created_at) AS updated_at, MIN(created_at) AS created_at FROM memories");
    document_conditions(&mut q, project.id, status);
    q.push(" GROUP BY metadata->>'parent_doc_id', metadata->>'title', metadata->>'status' ORDER BY MAX(created_at) DESC LIMIT ").push_bind(limit).push(" OFFSET ").push_bind(offset);
    let list = q
        .build_query_as::<DocumentSummary>()
        .fetch_all(pool)
        .await?;
    let mut total = QueryBuilder::<Postgres>::new(
        "SELECT COUNT(DISTINCT metadata->>'parent_doc_id') FROM memories",
    );
    document_conditions(&mut total, project.id, status);
    let count = total.build_query_scalar::<i64>().fetch_one(pool).await?;
    Ok(
        json!({"list": list, "total": count, "pageSize":limit,"pageNum":if limit>0 {offset/limit+1}else{1}, "project":project}),
    )
}

pub async fn detail(pool: &PgPool, name: &str, doc_id: &str) -> Result<DocumentDetail, AppError> {
    let project = ensure_project(pool, name).await?;
    let mut chunks = sqlx::query_as::<_, Memory>(&format!("SELECT {} FROM memories WHERE project_id=$1 AND metadata->>'parent_doc_id'=$2 ORDER BY (metadata->>'chunk_index')::int ASC", memory::MEMORY_FIELDS))
        .bind(project.id).bind(doc_id).fetch_all(pool).await?;
    if chunks.is_empty() {
        return Err(AppError::not_found("Document not found"));
    }
    for chunk in &mut chunks {
        chunk.score = Some(0.0);
        chunk.similarity = Some(0.0);
    }
    let first = &chunks[0];
    Ok(DocumentDetail {
        doc_id: doc_id.to_owned(),
        title: first.metadata.get("title").cloned().unwrap_or(json!("")),
        status: first
            .metadata
            .get("status")
            .cloned()
            .unwrap_or(json!("active")),
        chunk_count: chunks.len(),
        created_at: first.created_at,
        updated_at: chunks.iter().filter_map(|m| m.created_at).max(),
        chunks,
    })
}

pub async fn search(
    state: &AppState,
    name: &str,
    input: SearchRequest,
) -> Result<Vec<Memory>, AppError> {
    memory::validate_page(input.limit, 0)?;
    memory::validate_content(&input.q, "q")?;
    let project = ensure_project(&state.pool, name).await?;
    let filter = MemoryFilter {
        project_name: None,
        kinds: input.kinds.as_ref().map(|k| k.csv()),
        client_name: input.client_name,
        source: input.source,
        api_key_label: input.api_key_label,
        status: input.status,
    };
    memory::search(state, &filter, Some(project.id), input.q, input.limit).await
}

pub async fn delete_document(
    pool: &PgPool,
    name: &str,
    id: &str,
    whole_doc: bool,
) -> Result<Value, AppError> {
    let project = ensure_project(pool, name).await?;
    if whole_doc {
        let count = sqlx::query(
            "DELETE FROM memories WHERE project_id=$1 AND metadata->>'parent_doc_id'=$2",
        )
        .bind(project.id)
        .bind(id)
        .execute(pool)
        .await?
        .rows_affected();
        if count == 0 {
            return Err(AppError::not_found("Document not found"));
        }
        Ok(json!({"message":format!("Deleted {count} chunks"),"deleted_count":count}))
    } else {
        let id = Uuid::parse_str(id).map_err(|_| AppError::bad_request("Invalid memory ID"))?;
        let count = sqlx::query("DELETE FROM memories WHERE project_id=$1 AND id=$2")
            .bind(project.id)
            .bind(id)
            .execute(pool)
            .await?
            .rows_affected();
        if count == 0 {
            return Err(AppError::not_found("Memory not found"));
        }
        Ok(json!({"message":"Memory deleted"}))
    }
}

pub async fn delete(pool: &PgPool, name: &str) -> Result<(), AppError> {
    memory::forbid_default_project(name)?;
    let mut tx = pool.begin().await?;
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(name)
        .execute(&mut *tx)
        .await?;
    let id = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM projects WHERE name=$1 ORDER BY created_at LIMIT 1 FOR UPDATE",
    )
    .bind(name)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::not_found("Project not found"))?;
    sqlx::query("DELETE FROM memories WHERE project_id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("DELETE FROM projects WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn old_chunk_keeps_its_heading_when_next_heading_arrives() {
        let chunks = chunk_markdown("# 第一章\n正文\n## 子节\n内容\n# 第二章\n尾段", 2000);
        assert_eq!(chunks.len(), 3);
        assert_eq!(chunks[0].heading, "第一章");
        assert_eq!(chunks[1].heading, "第一章 > 子节");
        assert_eq!(chunks[2].heading, "第二章");
    }
    #[test]
    fn unicode_count_matches_characters_not_utf8_bytes() {
        let chunks = chunk_markdown("中文中文\n另行", 5);
        assert_eq!(chunks.len(), 2);
        assert_eq!(chunks[0].content, "中文中文");
        assert_eq!(chunks[1].content, "另行");
        assert!(chunk_markdown(" \n\t", 2000).is_empty());
    }
    #[test]
    fn heading_requires_one_to_six_hashes_and_whitespace() {
        assert_eq!(heading("# 一"), Some((1, "一")));
        assert_eq!(heading("######\t六"), Some((6, "六")));
        assert!(heading("####### 七").is_none());
        assert!(heading("#无空格").is_none());
        assert!(heading(" # 缩进").is_none());
    }
    #[test]
    fn names_and_search_kind_forms_validate() {
        assert!(validate_name("").is_err());
        assert!(validate_name("   ").is_err());
        assert!(validate_name(&"中".repeat(256)).is_err());
        assert!(validate_name("中文项目").is_ok());
        let a: crate::modules::project::model::SearchRequest =
            serde_json::from_value(json!({"q":"中文","kinds":["user_fact","user_raw"]})).unwrap();
        assert_eq!(a.kinds.unwrap().csv(), "user_fact,user_raw");
    }
}
