use super::model::{CreateDecision, CreateMemory, Memory, MemoryFilter, NewMemory, Page};
use crate::{error::AppError, modules::policy::service as policy, state::AppState};
use axum::http::StatusCode;
use serde_json::{json, Value};
use sqlx::{PgPool, Postgres, QueryBuilder};
use uuid::Uuid;

pub const MEMORY_FIELDS: &str = "id, project_name, client_name, api_key_label, content, COALESCE(metadata, '{}'::jsonb) AS metadata, memory_kind, project_id, source, summary, COALESCE(credibility, 1.0)::float8 AS credibility, COALESCE(use_count, 0) AS use_count, COALESCE(success_count, 0) AS success_count, COALESCE(fail_count, 0) AS fail_count, created_at";

pub fn validate_page(limit: i64, offset: i64) -> Result<(), AppError> {
    if !(0..=1000).contains(&limit) || offset < 0 {
        return Err(AppError::bad_request(
            "limit must be between 0 and 1000 and offset must not be negative",
        ));
    }
    Ok(())
}

pub fn validate_content(content: &str, field: &str) -> Result<(), AppError> {
    if content.is_empty() {
        return Err(AppError::bad_request(format!("{field} is required")));
    }
    Ok(())
}

pub fn vector_literal(vector: &[f32]) -> Result<String, AppError> {
    if vector.len() != 512 || vector.iter().any(|v| !v.is_finite()) {
        return Err(AppError::unavailable(
            "Embedding returned an invalid 512-dimensional vector",
        ));
    }
    Ok(format!(
        "[{}]",
        vector
            .iter()
            .map(f32::to_string)
            .collect::<Vec<_>>()
            .join(",")
    ))
}

pub async fn embeddings(state: &AppState, texts: Vec<String>) -> Result<Vec<Vec<f32>>, AppError> {
    let count = texts.len();
    let vectors = state.embedder.embed(texts).await?;
    if vectors.len() != count {
        return Err(AppError::unavailable(
            "Embedding result count does not match input",
        ));
    }
    for vector in &vectors {
        vector_literal(vector)?;
    }
    Ok(vectors)
}

fn add_filters(
    q: &mut QueryBuilder<'_, Postgres>,
    filter: &MemoryFilter,
    project_id: Option<Uuid>,
    kinds: Option<Vec<String>>,
) {
    q.push(" WHERE TRUE");
    if let Some(id) = project_id {
        q.push(" AND project_id = ").push_bind(id);
    } else if let Some(name) = &filter.project_name {
        q.push(" AND project_name = ").push_bind(name.clone());
    }
    let kinds = kinds.unwrap_or_else(|| {
        filter
            .kinds
            .as_ref()
            .map(|s| {
                s.split(',')
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(str::to_owned)
                    .collect()
            })
            .unwrap_or_else(|| {
                if project_id.is_some() {
                    vec!["project_chunk".to_owned()]
                } else {
                    policy::searchable_kinds()
                }
            })
    });
    if !kinds.is_empty() {
        q.push(" AND memory_kind = ANY(").push_bind(kinds).push(")");
    }
    if let Some(s) = filter.client_name.as_ref().filter(|s| !s.is_empty()) {
        q.push(" AND client_name ILIKE ")
            .push_bind(format!("%{s}%"));
    }
    if let Some(s) = filter.source.as_ref().filter(|s| !s.is_empty()) {
        q.push(" AND source = ").push_bind(s.clone());
    }
    if let Some(s) = filter.api_key_label.as_ref().filter(|s| !s.is_empty()) {
        q.push(" AND api_key_label ILIKE ")
            .push_bind(format!("%{s}%"));
    }
    match filter.status.as_deref().filter(|s| !s.is_empty()) {
        Some("all") => {}
        Some("active") => {
            q.push(" AND (metadata->>'status' IS NULL OR metadata->>'status' = 'active')");
        }
        Some(status) => {
            q.push(" AND metadata->>'status' = ")
                .push_bind(status.to_owned());
        }
        None => {
            q.push(" AND (metadata->>'status' IS NULL OR metadata->>'status' != 'deprecated')");
        }
    }
}

pub async fn list_rows(
    pool: &PgPool,
    filter: &MemoryFilter,
    project_id: Option<Uuid>,
    limit: i64,
    offset: i64,
    kinds: Option<Vec<String>>,
) -> Result<Vec<Memory>, AppError> {
    validate_page(limit, offset)?;
    let mut q = QueryBuilder::<Postgres>::new(format!("SELECT {MEMORY_FIELDS} FROM memories"));
    add_filters(&mut q, filter, project_id, kinds);
    q.push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(limit)
        .push(" OFFSET ")
        .push_bind(offset);
    Ok(q.build_query_as::<Memory>().fetch_all(pool).await?)
}

pub async fn count(
    pool: &PgPool,
    filter: &MemoryFilter,
    project_id: Option<Uuid>,
) -> Result<i64, AppError> {
    let mut q = QueryBuilder::<Postgres>::new("SELECT COUNT(*) FROM memories");
    add_filters(&mut q, filter, project_id, None);
    Ok(q.build_query_scalar::<i64>().fetch_one(pool).await?)
}

pub async fn list(
    state: &AppState,
    filter: &MemoryFilter,
    limit: i64,
    offset: i64,
) -> Result<Page<Memory>, AppError> {
    let rows = list_rows(&state.pool, filter, None, limit, offset, None).await?;
    let total = count(&state.pool, filter, None).await?;
    Ok(Page::new(rows, total, limit, offset))
}

pub async fn search(
    state: &AppState,
    filter: &MemoryFilter,
    project_id: Option<Uuid>,
    query: String,
    limit: i64,
) -> Result<Vec<Memory>, AppError> {
    validate_page(limit, 0)?;
    validate_content(&query, "q")?;
    let vectors = embeddings(state, vec![query]).await?;
    let vector = vector_literal(&vectors[0])?;
    let mut filter = filter.clone();
    if project_id.is_none() && filter.project_name.as_ref().is_none_or(|s| s.is_empty()) {
        filter.project_name = Some("default".to_owned());
    }
    let mut q =
        QueryBuilder::<Postgres>::new(format!("SELECT {MEMORY_FIELDS}, COALESCE(1 - (vector <=> "));
    q.push_bind(vector.clone())
        .push("::vector), 0)::float8 AS similarity, COALESCE(((1 - (vector <=> ")
        .push_bind(vector)
        .push("::vector)) * 0.8 + COALESCE(credibility, 1.0) * 0.2) * (")
        .push(policy::score_sql())
        .push("), 0)::float8 AS score FROM memories");
    add_filters(&mut q, &filter, project_id, None);
    q.push(" ORDER BY score DESC LIMIT ").push_bind(limit);
    let mut results = q.build_query_as::<Memory>().fetch_all(&state.pool).await?;
    if project_id.is_none() {
        let mut injected = list_rows(
            &state.pool,
            &MemoryFilter {
                project_name: filter.project_name.clone(),
                ..Default::default()
            },
            None,
            100,
            0,
            Some(policy::injectable_kinds()),
        )
        .await?;
        injected.retain(|m| !results.iter().any(|r| r.id == m.id));
        for item in &mut injected {
            item.score = Some(0.0);
            item.similarity = Some(0.0);
        }
        injected.append(&mut results);
        results = injected;
    }
    Ok(results)
}

pub async fn insert(pool: &PgPool, item: NewMemory<'_>) -> Result<Uuid, AppError> {
    let vector = vector_literal(item.vector)?;
    Ok(sqlx::query_scalar::<_, Uuid>("INSERT INTO memories (project_name, content, vector, metadata, client_name, api_key_label, memory_kind, project_id, source, content_hash) VALUES ($1,$2,$3::vector,$4,$5,$6,$7,$8,$9,$10) RETURNING id")
        .bind(item.project_name).bind(item.content).bind(vector).bind(item.metadata).bind(item.client_name).bind(item.api_key_label).bind(item.memory_kind).bind(item.project_id).bind(item.source).bind(item.content_hash).fetch_one(pool).await?)
}

pub async fn add(state: &AppState, input: CreateMemory, label: &str) -> Result<Value, AppError> {
    validate_content(&input.content, "content")?;
    let facts = state
        .facts
        .extract(input.content.clone())
        .await
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>();
    if facts.is_empty() {
        let vectors = embeddings(state, vec![input.content.clone()]).await?;
        let mut meta = input.metadata;
        meta.insert("type".to_owned(), json!("raw"));
        let id = insert(
            &state.pool,
            NewMemory {
                project_name: &input.project_name,
                content: &input.content,
                vector: &vectors[0],
                metadata: Value::Object(meta),
                client_name: &input.client_name,
                api_key_label: label,
                memory_kind: "user_raw",
                project_id: None,
                source: "chat",
                content_hash: None,
            },
        )
        .await?;
        return Ok(json!({"id": id, "facts": [], "stored_content": input.content}));
    }
    let vectors = embeddings(state, facts.clone()).await?;
    let mut tx = state.pool.begin().await?;
    let mut stored = Vec::with_capacity(facts.len());
    for (fact, vector) in facts.into_iter().zip(vectors) {
        let mut meta = input.metadata.clone();
        meta.insert("type".to_owned(), json!("fact"));
        let id = sqlx::query_scalar::<_, Uuid>("INSERT INTO memories (project_name, content, vector, metadata, client_name, api_key_label, memory_kind, source) VALUES ($1,$2,$3::vector,$4,$5,$6,'user_fact','chat') RETURNING id")
            .bind(&input.project_name).bind(&fact).bind(vector_literal(&vector)?).bind(Value::Object(meta)).bind(&input.client_name).bind(label).fetch_one(&mut *tx).await?;
        stored.push(json!({"id": id, "fact": fact}));
    }
    tx.commit().await?;
    Ok(json!({"id": stored.first().map(|s| s["id"].clone()), "facts": stored}))
}

pub async fn add_direct(
    state: &AppState,
    input: CreateMemory,
    label: &str,
) -> Result<Uuid, AppError> {
    validate_content(&input.content, "content")?;
    let vectors = embeddings(state, vec![input.content.clone()]).await?;
    insert(
        &state.pool,
        NewMemory {
            project_name: &input.project_name,
            content: &input.content,
            vector: &vectors[0],
            metadata: Value::Object(input.metadata),
            client_name: &input.client_name,
            api_key_label: label,
            memory_kind: "user_fact",
            project_id: None,
            source: "chat",
            content_hash: None,
        },
    )
    .await
}

pub async fn add_kind(
    state: &AppState,
    mut input: CreateMemory,
    label: &str,
    kind: &str,
    source: &str,
    tag: &str,
) -> Result<Value, AppError> {
    validate_content(&input.content, "content")?;
    let vectors = embeddings(state, vec![input.content.clone()]).await?;
    input.metadata.insert("type".to_owned(), json!(tag));
    let id = insert(
        &state.pool,
        NewMemory {
            project_name: &input.project_name,
            content: &input.content,
            vector: &vectors[0],
            metadata: Value::Object(input.metadata),
            client_name: &input.client_name,
            api_key_label: label,
            memory_kind: kind,
            project_id: None,
            source,
            content_hash: None,
        },
    )
    .await?;
    Ok(json!({"id": id, "kind": kind, "content": input.content}))
}

pub async fn add_decision(
    state: &AppState,
    input: CreateDecision,
    label: &str,
) -> Result<Value, AppError> {
    validate_content(&input.decision, "decision")?;
    let mut metadata = input.metadata;
    metadata.insert("rationale".to_owned(), json!(input.rationale));
    metadata.insert("alternatives".to_owned(), json!(input.alternatives));
    let result = add_kind(
        state,
        CreateMemory {
            content: input.decision.clone(),
            project_name: input.project_name,
            client_name: input.client_name,
            metadata,
        },
        label,
        "architecture_decision",
        "decision",
        "decision",
    )
    .await?;
    Ok(
        json!({"id": result["id"], "kind": "architecture_decision", "decision": input.decision, "rationale": input.rationale, "alternatives": input.alternatives}),
    )
}

pub async fn delete(pool: &PgPool, project_name: &str, id: Uuid) -> Result<(), AppError> {
    let result = sqlx::query("DELETE FROM memories WHERE id = $1 AND project_name = $2")
        .bind(id)
        .bind(project_name)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::not_found("Memory not found"));
    }
    Ok(())
}

pub async fn delete_all(pool: &PgPool, project_name: &str) -> Result<u64, AppError> {
    Ok(sqlx::query("DELETE FROM memories WHERE project_name = $1")
        .bind(project_name)
        .execute(pool)
        .await?
        .rows_affected())
}

pub async fn feedback(pool: &PgPool, id: Uuid, rating: i32) -> Result<Value, AppError> {
    if rating != 1 && rating != -1 {
        return Err(AppError::bad_request("rating must be 1 (good) or -1 (bad)"));
    }
    let result = sqlx::query_as::<_, Memory>(&format!("UPDATE memories SET use_count = COALESCE(use_count,0) + 1, success_count = COALESCE(success_count,0) + CASE WHEN $2 = 1 THEN 1 ELSE 0 END, fail_count = COALESCE(fail_count,0) + CASE WHEN $2 = -1 THEN 1 ELSE 0 END, credibility = (COALESCE(success_count,0) + CASE WHEN $2 = 1 THEN 1 ELSE 0 END)::float8 / (COALESCE(use_count,0) + 1) WHERE id = $1 RETURNING {MEMORY_FIELDS}"))
        .bind(id).bind(rating).fetch_optional(pool).await?.ok_or_else(|| AppError::not_found("Memory not found"))?;
    Ok(
        json!({"id":result.id,"content":result.content,"credibility":result.credibility,"use_count":result.use_count,"success_count":result.success_count,"fail_count":result.fail_count,"message":"Feedback applied"}),
    )
}

pub fn forbid_default_project(name: &str) -> Result<(), AppError> {
    if name == "default" {
        return Err(AppError::new(
            StatusCode::FORBIDDEN,
            "Cannot delete the default project",
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vector_requires_finite_exact_dimension() {
        assert!(vector_literal(&vec![0.1; 512]).is_ok());
        assert!(vector_literal(&vec![0.1; 511]).is_err());
        assert!(vector_literal(&vec![f32::NAN; 512]).is_err());
        assert!(vector_literal(&vec![f32::INFINITY; 512]).is_err());
    }
    #[test]
    fn boundaries_and_pagination() {
        assert!(validate_page(0, 0).is_ok());
        assert!(validate_page(-1, 0).is_err());
        assert!(validate_page(1001, 0).is_err());
        assert!(validate_page(20, -1).is_err());
        assert_eq!(Page::<()>::new(vec![], 0, 20, 40).page_num, 3);
        assert!(validate_content("", "content").is_err());
        assert!(forbid_default_project("default").is_err());
        assert!(forbid_default_project("默认").is_ok());
    }

    #[test]
    fn filters_bind_user_values_and_keep_project_scope() {
        let filter = MemoryFilter {
            project_name: Some("ignored-when-id-present".into()),
            client_name: Some("x' OR TRUE --".into()),
            source: Some("upload".into()),
            status: Some("active".into()),
            ..Default::default()
        };
        let mut q = QueryBuilder::<Postgres>::new("SELECT id FROM memories");
        add_filters(&mut q, &filter, Some(Uuid::nil()), None);
        let sql = q.sql();
        assert!(sql.contains("project_id = $1"));
        assert!(!sql.contains("project_name ="));
        assert!(!sql.contains("OR TRUE"));
        assert!(sql.contains("memory_kind = ANY("));
        assert!(sql.contains("metadata->>'status' = 'active'"));
    }

    #[test]
    fn default_and_all_status_filters_differ() {
        let mut q = QueryBuilder::<Postgres>::new("SELECT id FROM memories");
        add_filters(&mut q, &MemoryFilter::default(), None, None);
        assert!(q.sql().contains("!= 'deprecated'"));
        let mut q = QueryBuilder::<Postgres>::new("SELECT id FROM memories");
        add_filters(
            &mut q,
            &MemoryFilter {
                status: Some("all".into()),
                ..Default::default()
            },
            None,
            None,
        );
        assert!(!q.sql().contains("metadata->>'status'"));
    }
}
