use ranxin_memory_server::modules::{
    memory::{
        model::{MemoryFilter, NewMemory},
        service as memory,
    },
    project::service as project,
};
use serde_json::json;
use sqlx::{
    postgres::{PgConnectOptions, PgPoolOptions},
    PgPool,
};
use std::{str::FromStr, time::Duration};
use uuid::Uuid;

async fn isolated_pool() -> PgPool {
    let url = std::env::var("MEMORY_TEST_DATABASE_URL").expect("Set MEMORY_TEST_DATABASE_URL to an explicitly provisioned local db_ranxin_memory_test database");
    let options = PgConnectOptions::from_str(&url).expect("Invalid test connection options");
    assert!(
        matches!(options.get_host(), "localhost" | "127.0.0.1" | "::1"),
        "Only a local disposable database is accepted"
    );
    assert_eq!(
        options.get_database(),
        Some("db_ranxin_memory_test"),
        "The test must never connect to a business database"
    );
    PgPoolOptions::new()
        .max_connections(4)
        .acquire_timeout(Duration::from_secs(3))
        .connect_with(options)
        .await
        .expect("Test database unavailable; apply the existing memory migrations separately")
}

#[tokio::test]
#[ignore = "Requires an explicitly provisioned local db_ranxin_memory_test with the existing memory schema and pgvector"]
async fn pgvector_scoping_feedback_and_document_deletion() {
    let pool = isolated_pool().await;
    let name = format!("rust-business-{}", Uuid::new_v4());
    let other = format!("rust-business-{}", Uuid::new_v4());
    let p = project::create(&pool, &name, "isolated Rust contract test")
        .await
        .unwrap();
    let second = project::create(&pool, &other, "").await.unwrap();
    assert!(project::create(&pool, &name, "").await.is_err());
    let mut vector = vec![0.0; 512];
    vector[0] = 1.0;
    let id = memory::insert(
        &pool,
        NewMemory {
            project_name: &name,
            content: "测试记忆",
            vector: &vector,
            metadata: json!({"status":"active"}),
            client_name: "test-client",
            api_key_label: "synthetic-test",
            memory_kind: "user_fact",
            project_id: Some(p.id),
            source: "chat",
            content_hash: None,
        },
    )
    .await
    .unwrap();
    let filter = MemoryFilter {
        project_name: Some(name.clone()),
        ..Default::default()
    };
    assert_eq!(memory::count(&pool, &filter, None).await.unwrap(), 1);
    assert!(
        memory::list_rows(&pool, &filter, Some(second.id), 20, 0, None)
            .await
            .unwrap()
            .is_empty()
    );
    let feedback = memory::feedback(&pool, id, 1).await.unwrap();
    assert_eq!(feedback["use_count"], 1);
    assert_eq!(feedback["success_count"], 1);
    assert_eq!(feedback["credibility"], 1.0);
    let feedback = memory::feedback(&pool, id, -1).await.unwrap();
    assert_eq!(feedback["use_count"], 2);
    assert_eq!(feedback["credibility"], 0.5);
    let similarity = sqlx::query_scalar::<_, f64>(
        "SELECT (1-(vector <=> $1::vector))::float8 FROM memories WHERE id=$2",
    )
    .bind(memory::vector_literal(&vector).unwrap())
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!((similarity - 1.0).abs() < 1e-6);
    assert!(memory::delete(&pool, &other, id).await.is_err());
    memory::delete(&pool, &name, id).await.unwrap();
    let doc = Uuid::new_v4().to_string();
    let a = memory::insert(
        &pool,
        NewMemory {
            project_name: &name,
            content: "文档块一",
            vector: &vector,
            metadata: json!({"parent_doc_id":doc,"chunk_index":0,"title":"标题","status":"active"}),
            client_name: "",
            api_key_label: "synthetic-test",
            memory_kind: "project_chunk",
            project_id: Some(p.id),
            source: "upload",
            content_hash: None,
        },
    )
    .await
    .unwrap();
    let b = memory::insert(
        &pool,
        NewMemory {
            project_name: &name,
            content: "文档块二",
            vector: &vector,
            metadata: json!({"parent_doc_id":doc,"chunk_index":1,"title":"标题","status":"active"}),
            client_name: "",
            api_key_label: "synthetic-test",
            memory_kind: "project_chunk",
            project_id: Some(p.id),
            source: "upload",
            content_hash: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(
        project::detail(&pool, &name, &doc)
            .await
            .unwrap()
            .chunk_count,
        2
    );
    let summaries = project::documents(&pool, &name, 20, 0, None).await.unwrap();
    assert_eq!(summaries["total"], 1);
    project::delete_document(&pool, &name, &a.to_string(), false)
        .await
        .unwrap();
    assert_eq!(
        project::detail(&pool, &name, &doc).await.unwrap().chunks[0].id,
        b
    );
    assert!(project::delete_document(&pool, &other, &doc, true)
        .await
        .is_err());
    let removed = project::delete_document(&pool, &name, &doc, true)
        .await
        .unwrap();
    assert_eq!(removed["deleted_count"], 1);
    assert!(project::detail(&pool, &name, &doc).await.is_err());
    project::delete(&pool, &name).await.unwrap();
    project::delete(&pool, &other).await.unwrap();
    pool.close().await;
}
