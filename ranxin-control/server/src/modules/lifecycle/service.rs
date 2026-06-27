use sqlx::PgPool;

use crate::{clients::docker::DockerClient, error::AppResult};

use super::model::{LifecycleAction, LifecycleEvent, LifecycleStatus};

/// 记录生命周期事件
async fn record_event(
    pool: &PgPool,
    project_id: i32,
    action: LifecycleAction,
    status: LifecycleStatus,
    output: Option<String>,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let event = sqlx::query_as::<_, LifecycleEvent>(
        r#"
        INSERT INTO lifecycle_events (project_id, action, status, output, triggered_by)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING *
        "#,
    )
    .bind(project_id)
    .bind(&action)
    .bind(&status)
    .bind(output)
    .bind(triggered_by)
    .fetch_one(pool)
    .await?;

    Ok(event)
}

/// 启动项目 Entry 容器
pub async fn start_project(
    pool: &PgPool,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let docker = DockerClient::new();
    let project = crate::modules::project::service::get_project(pool, project_id).await?;

    let result = docker.start_compose(&project.compose_file_path).await;

    let (status, output) = match result {
        Ok(msg) => (LifecycleStatus::Success, Some(msg)),
        Err(e) => (LifecycleStatus::Failed, Some(e.to_string())),
    };

    record_event(pool, project_id, LifecycleAction::Start, status, output, triggered_by).await
}

/// 停止项目 Entry 容器
pub async fn stop_project(
    pool: &PgPool,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let docker = DockerClient::new();
    let project = crate::modules::project::service::get_project(pool, project_id).await?;

    let result = docker.stop_compose(&project.compose_file_path).await;

    let (status, output) = match result {
        Ok(msg) => (LifecycleStatus::Success, Some(msg)),
        Err(e) => (LifecycleStatus::Failed, Some(e.to_string())),
    };

    record_event(pool, project_id, LifecycleAction::Stop, status, output, triggered_by).await
}

/// 重启项目 Entry 容器
pub async fn restart_project(
    pool: &PgPool,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let docker = DockerClient::new();
    let project = crate::modules::project::service::get_project(pool, project_id).await?;

    let result = docker.restart_compose(&project.compose_file_path).await;

    let (status, output) = match result {
        Ok(msg) => (LifecycleStatus::Success, Some(msg)),
        Err(e) => (LifecycleStatus::Failed, Some(e.to_string())),
    };

    record_event(pool, project_id, LifecycleAction::Restart, status, output, triggered_by).await
}

/// 查询项目的生命周期事件
pub async fn list_events(pool: &PgPool, project_id: i32, limit: i64) -> AppResult<Vec<LifecycleEvent>> {
    let events = sqlx::query_as::<_, LifecycleEvent>(
        "SELECT * FROM lifecycle_events WHERE project_id = $1 ORDER BY created_at DESC LIMIT $2",
    )
    .bind(project_id)
    .bind(limit)
    .fetch_all(pool)
    .await?;

    Ok(events)
}
