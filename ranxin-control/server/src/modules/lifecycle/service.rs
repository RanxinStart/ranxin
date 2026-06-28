use sqlx::PgPool;

use crate::{
    clients::docker::DockerClient,
    config::Config,
    error::AppResult,
    modules::{
        config::service as config_service,
        project::{model::ProjectStatus, service as project_service},
    },
};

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

/// 更新生命周期事件状态与输出
async fn update_event(pool: &PgPool, event_id: i32, status: LifecycleStatus, output: Option<String>) -> AppResult<()> {
    sqlx::query("UPDATE lifecycle_events SET status = $1, output = $2 WHERE id = $3")
        .bind(&status)
        .bind(output)
        .bind(event_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// 启动项目 Entry 容器（异步执行）
pub async fn start_project(
    pool: &PgPool,
    app_config: &Config,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let event = record_event(
        pool,
        project_id,
        LifecycleAction::Start,
        LifecycleStatus::Pending,
        None,
        triggered_by.clone(),
    )
    .await?;

    let pool = pool.clone();
    let config = app_config.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.start_compose(&compose_path).await {
            Ok(msg) => {
                match config_service::apply_config(&pool, &config, triggered_by).await {
                    Ok(_) => {
                        if let Err(e) = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await {
                            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("Gateway 已重载，但状态更新失败: {}", e))).await;
                            return;
                        }
                        let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n项目已上线，Gateway 配置已重载", msg))).await;
                    }
                    Err(e) => {
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await;
                        let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("{}\n容器启动成功，但 Gateway 配置应用失败，已回滚为离线: {}", msg, e))).await;
                    }
                }
            }
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
            }
        }
    });

    Ok(event)
}

/// 停止项目 Entry 容器（异步执行）
pub async fn stop_project(
    pool: &PgPool,
    app_config: &Config,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let event = record_event(
        pool,
        project_id,
        LifecycleAction::Stop,
        LifecycleStatus::Pending,
        None,
        triggered_by.clone(),
    )
    .await?;

    let pool = pool.clone();
    let config = app_config.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        // 1. 先将项目置为 offline，使后续生成的 Gateway 配置不再包含它
        if let Err(e) = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await {
            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("更新状态失败: {}", e))).await;
            return;
        }

        // 2. 先生成并应用 Gateway 配置，避免流量进入即将停止的容器
        if let Err(e) = config_service::apply_config(&pool, &config, triggered_by).await {
            // 应用失败时回滚状态，保持原在线状态
            let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await;
            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("Gateway 配置应用失败: {}", e))).await;
            return;
        }

        // 3. 停止容器
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        let (status, output) = match docker.stop_compose(&compose_path).await {
            Ok(msg) => (LifecycleStatus::Success, Some(format!("{}\n项目已下线，Gateway 配置已移除", msg))),
            Err(e) => (LifecycleStatus::Failed, Some(e.to_string())),
        };
        let _ = update_event(&pool, event.id, status, output).await;
    });

    Ok(event)
}

/// 重启项目 Entry 容器（异步执行）
pub async fn restart_project(
    pool: &PgPool,
    app_config: &Config,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let event = record_event(
        pool,
        project_id,
        LifecycleAction::Restart,
        LifecycleStatus::Pending,
        None,
        triggered_by.clone(),
    )
    .await?;

    let pool = pool.clone();
    let config = app_config.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.restart_compose(&compose_path).await {
            Ok(msg) => {
                match config_service::apply_config(&pool, &config, triggered_by).await {
                    Ok(_) => {
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await;
                        let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n项目已重启，Gateway 配置已重载", msg))).await;
                    }
                    Err(e) => {
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await;
                        let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("{}\n容器重启成功，但 Gateway 配置应用失败，已回滚为离线: {}", msg, e))).await;
                    }
                }
            }
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
            }
        }
    });

    Ok(event)
}

/// 构建项目镜像（异步执行）
pub async fn build_project(
    pool: &PgPool,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let event = record_event(
        pool,
        project_id,
        LifecycleAction::Build,
        LifecycleStatus::Pending,
        None,
        triggered_by,
    )
    .await?;

    let pool = pool.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.build_compose(&compose_path).await {
            Ok(msg) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n镜像构建完成", msg))).await;
            }
            Err(e) => {
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
            }
        }
    });

    Ok(event)
}

/// 健康检查：查询项目 Entry 容器运行状态
pub async fn health_check_project(
    pool: &PgPool,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let docker = DockerClient::new()?;

    let result = docker.inspect_container(&project.entry_service).await;
    let (status, output) = match result {
        Ok(health) => {
            let output = format!(
                "running={}, health={}",
                health.running,
                health.health_status.as_deref().unwrap_or("unknown")
            );
            if health.running {
                (LifecycleStatus::Success, Some(output))
            } else {
                (LifecycleStatus::Failed, Some(output))
            }
        }
        Err(e) => (LifecycleStatus::Failed, Some(e.to_string())),
    };

    record_event(
        pool,
        project_id,
        LifecycleAction::HealthCheck,
        status,
        output,
        triggered_by,
    )
    .await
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
