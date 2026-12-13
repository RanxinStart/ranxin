use std::sync::Arc;

use sqlx::PgPool;
use tokio::sync::Mutex;
use tracing::{error, info, warn};

use crate::{
    clients::docker::{ContainerHealth, ContainerInspect, DockerClient},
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
    sqlx::query("UPDATE lifecycle_events SET status = $1, output = $2, updated_at = NOW() WHERE id = $3")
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
    apply_lock: &Arc<Mutex<()>>,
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
    let apply_lock = apply_lock.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        info!(event_id = event.id, project_id, action = "start", "开始生命周期操作");
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                error!(event_id = event.id, error = %e, "连接 Docker daemon 失败");
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.start_compose(&compose_path).await {
            Ok(msg) => {
                info!(event_id = event.id, "容器启动成功，准备应用 Gateway 配置");
                match config_service::apply_config(&pool, &config, &apply_lock, triggered_by).await {
                    Ok(_) => {
                        if let Err(e) = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await {
                            error!(event_id = event.id, error = %e, "Gateway 已重载，但项目状态更新失败");
                            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("Gateway 已重载，但状态更新失败: {}", e))).await;
                            return;
                        }
                        info!(event_id = event.id, "项目已上线");
                        let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n项目已上线，Gateway 配置已重载", msg))).await;
                    }
                    Err(e) => {
                        warn!(event_id = event.id, error = %e, "Gateway 配置应用失败，回滚项目状态为 offline");
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await;
                        let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("{}\n容器启动成功，但 Gateway 配置应用失败，已回滚为离线: {}", msg, e))).await;
                    }
                }
            }
            Err(e) => {
                error!(event_id = event.id, error = %e, "容器启动失败");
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
    apply_lock: &Arc<Mutex<()>>,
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
    let apply_lock = apply_lock.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        info!(event_id = event.id, project_id, action = "stop", "开始生命周期操作");
        // 1. 先将项目置为 offline，使后续生成的 Gateway 配置不再包含它
        if let Err(e) = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await {
            error!(event_id = event.id, error = %e, "更新项目状态失败");
            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("更新状态失败: {}", e))).await;
            return;
        }

        // 2. 先生成并应用 Gateway 配置，避免流量进入即将停止的容器
        if let Err(e) = config_service::apply_config(&pool, &config, &apply_lock, triggered_by).await {
            // 应用失败时回滚状态，保持原在线状态
            warn!(event_id = event.id, error = %e, "Gateway 配置应用失败，回滚项目状态为 online");
            let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await;
            let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("Gateway 配置应用失败: {}", e))).await;
            return;
        }

        // 3. 停止容器
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                error!(event_id = event.id, error = %e, "连接 Docker daemon 失败");
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        let (status, output) = match docker.stop_compose(&compose_path).await {
            Ok(msg) => {
                info!(event_id = event.id, "项目已下线");
                (LifecycleStatus::Success, Some(format!("{}\n项目已下线，Gateway 配置已移除", msg)))
            }
            Err(e) => {
                error!(event_id = event.id, error = %e, "停止容器失败");
                (LifecycleStatus::Failed, Some(e.to_string()))
            }
        };
        let _ = update_event(&pool, event.id, status, output).await;
    });

    Ok(event)
}

/// 重启项目 Entry 容器（异步执行）
pub async fn restart_project(
    pool: &PgPool,
    app_config: &Config,
    apply_lock: &Arc<Mutex<()>>,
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
    let apply_lock = apply_lock.clone();
    let compose_path = project.compose_file_path;
    tokio::spawn(async move {
        info!(event_id = event.id, project_id, action = "restart", "开始生命周期操作");
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                error!(event_id = event.id, error = %e, "连接 Docker daemon 失败");
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.restart_compose(&compose_path).await {
            Ok(msg) => {
                info!(event_id = event.id, "容器重启成功，准备应用 Gateway 配置");
                match config_service::apply_config(&pool, &config, &apply_lock, triggered_by).await {
                    Ok(_) => {
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Online).await;
                        info!(event_id = event.id, "项目已重启");
                        let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n项目已重启，Gateway 配置已重载", msg))).await;
                    }
                    Err(e) => {
                        warn!(event_id = event.id, error = %e, "Gateway 配置应用失败，回滚项目状态为 offline");
                        let _ = project_service::update_project_status(&pool, project_id, ProjectStatus::Offline).await;
                        let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(format!("{}\n容器重启成功，但 Gateway 配置应用失败，已回滚为离线: {}", msg, e))).await;
                    }
                }
            }
            Err(e) => {
                error!(event_id = event.id, error = %e, "容器重启失败");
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
        info!(event_id = event.id, project_id, action = "build", "开始生命周期操作");
        let docker = match DockerClient::new() {
            Ok(d) => d,
            Err(e) => {
                error!(event_id = event.id, error = %e, "连接 Docker daemon 失败");
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
                return;
            }
        };
        match docker.build_and_deploy(&compose_path).await {
            Ok(msg) => {
                info!(event_id = event.id, "构建并重建容器完成，新镜像已生效");
                let _ = update_event(&pool, event.id, LifecycleStatus::Success, Some(format!("{}\n构建并重建容器完成，新镜像已生效", msg))).await;
            }
            Err(e) => {
                error!(event_id = event.id, error = %e, "构建或重建失败");
                let _ = update_event(&pool, event.id, LifecycleStatus::Failed, Some(e.to_string())).await;
            }
        }
    });

    Ok(event)
}

/// 健康检查：查询项目 Entry 容器运行状态
pub async fn health_check_project(
    pool: &PgPool,
    app_config: &Config,
    apply_lock: &Arc<Mutex<()>>,
    project_id: i32,
    triggered_by: Option<String>,
) -> AppResult<LifecycleEvent> {
    let project = crate::modules::project::service::get_project(pool, project_id).await?;
    let docker = DockerClient::new()?;

    let (running, detail, inspect_ok) = match docker.inspect_container_outcome(&project.entry_service).await {
        Ok(ContainerInspect::Found(health)) => (
            health.running,
            format!(
                "running={}, health={}",
                health.running,
                health.health_status.as_deref().unwrap_or("unknown")
            ),
            true,
        ),
        Ok(ContainerInspect::NotFound) => (false, "容器不存在".to_string(), true),
        Err(e) => (false, e.to_string(), false),
    };

    let status = if running {
        LifecycleStatus::Success
    } else {
        LifecycleStatus::Failed
    };

    let mut output = Some(detail.clone());
    if inspect_ok && !running && project.status == ProjectStatus::Online {
        let operator = triggered_by
            .clone()
            .or_else(|| Some("system:health_check".to_string()));
        match demote_project_offline(pool, app_config, apply_lock, project_id, operator).await {
            Ok(()) => {
                output = Some(format!(
                    "{}\n容器未运行，项目状态已回写为 offline，Gateway 配置已重新应用",
                    detail
                ));
            }
            Err(e) => {
                output = Some(format!("{}\n容器未运行，项目状态回写失败: {}", detail, e));
            }
        }
    } else if !inspect_ok {
        output = Some(format!(
            "{}\n容器状态查询失败（非容器缺失），不回写项目状态",
            detail
        ));
    }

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

async fn demote_project_offline(
    pool: &PgPool,
    app_config: &Config,
    apply_lock: &Arc<Mutex<()>>,
    project_id: i32,
    applied_by: Option<String>,
) -> AppResult<()> {
    project_service::update_project_status(pool, project_id, ProjectStatus::Offline).await?;
    if let Err(e) = config_service::apply_config(pool, app_config, apply_lock, applied_by).await {
        let _ = project_service::update_project_status(pool, project_id, ProjectStatus::Online).await;
        return Err(e);
    }
    Ok(())
}

pub async fn status_patrol(pool: PgPool, app_config: Config, apply_lock: Arc<Mutex<()>>) {
    let mut interval = tokio::time::interval(std::time::Duration::from_secs(60));
    loop {
        interval.tick().await;
        if let Err(e) = patrol_once(&pool, &app_config, &apply_lock).await {
            warn!(error = %e, "在线状态巡检失败");
        }
    }
}

async fn patrol_once(
    pool: &PgPool,
    app_config: &Config,
    apply_lock: &Arc<Mutex<()>>,
) -> AppResult<()> {
    let online_projects = project_service::list_projects(pool, Some(ProjectStatus::Online)).await?;
    if online_projects.is_empty() {
        return Ok(());
    }

    let docker = match DockerClient::new() {
        Ok(d) => d,
        Err(e) => {
            warn!(error = %e, "巡检无法连接 Docker daemon，跳过本轮");
            return Ok(());
        }
    };

    for project in online_projects {
        let pending: bool = sqlx::query_scalar(
            r#"
            SELECT EXISTS (
                SELECT 1 FROM lifecycle_events
                WHERE project_id = $1
                  AND status = 'pending'
                  AND action IN ('start', 'stop', 'restart')
                  AND created_at >= NOW() - INTERVAL '60 seconds'
            )
            "#,
        )
        .bind(project.id)
        .fetch_one(pool)
        .await?;

        if pending {
            continue;
        }

        match docker.inspect_container_outcome(&project.entry_service).await {
            Ok(ContainerInspect::Found(health)) if health.running => continue,
            Ok(ContainerInspect::Found(_)) | Ok(ContainerInspect::NotFound) => {}
            Err(e) => {
                warn!(
                    project_id = project.id,
                    entry_service = %project.entry_service,
                    error = %e,
                    "巡检查询容器状态失败（非容器缺失），跳过该项目"
                );
                continue;
            }
        }

        info!(
            project_id = project.id,
            entry_service = %project.entry_service,
            "巡检发现 online 项目容器未运行，回写 offline 并重新应用 Gateway 配置"
        );

        if let Err(e) = demote_project_offline(
            pool,
            app_config,
            apply_lock,
            project.id,
            Some("system:patrol".to_string()),
        )
        .await
        {
            warn!(project_id = project.id, error = %e, "巡检回写项目状态失败");
        }
    }

    Ok(())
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

/// 启动时兜底：将过久的 pending 生命周期事件修正为实际状态
///
/// 适用场景：
/// 1. control server 自身被 restart/stop 时，后台任务随容器一起被终止，无法回写事件状态。
/// 2. 进程崩溃等异常导致后台任务丢失。
///
/// 注意：build 可能耗时较长，不参与兜底；只处理 start/stop/restart；阈值 60 秒。
pub async fn reconcile_pending_events(pool: &PgPool) -> AppResult<()> {
    let pending: Vec<LifecycleEvent> = sqlx::query_as::<_, LifecycleEvent>(
        r#"
        SELECT * FROM lifecycle_events
        WHERE status = 'pending'
          AND action IN ('start', 'stop', 'restart')
          AND created_at < NOW() - INTERVAL '60 seconds'
        ORDER BY created_at ASC
        "#,
    )
    .fetch_all(pool)
    .await?;

    if pending.is_empty() {
        return Ok(());
    }

    info!(count = pending.len(), "发现过久的 pending 生命周期事件，开始兜底修正");

    let docker = match DockerClient::new() {
        Ok(d) => d,
        Err(e) => {
            warn!(error = %e, "兜底修正时无法连接 Docker daemon，跳过");
            return Ok(());
        }
    };

    for event in pending {
        let project = match project_service::get_project(pool, event.project_id).await {
            Ok(p) => p,
            Err(e) => {
                warn!(event_id = event.id, error = %e, "兜底修正时查询项目失败，跳过");
                continue;
            }
        };

        let ContainerHealth { running, health_status } = match docker.inspect_container(&project.entry_service).await {
            Ok(h) => h,
            Err(e) => {
                warn!(event_id = event.id, entry_service = %project.entry_service, error = %e, "兜底修正时查询容器状态失败");
                let output = Some(format!("查询容器状态失败: {}", e));
                let _ = update_event(pool, event.id, LifecycleStatus::Failed, output).await;
                continue;
            }
        };

        if running {
            info!(event_id = event.id, entry_service = %project.entry_service, "容器运行中，将事件修正为 success");
            let output = Some(format!(
                "服务已恢复运行 (health={})",
                health_status.as_deref().unwrap_or("unknown")
            ));
            let _ = update_event(pool, event.id, LifecycleStatus::Success, output).await;
            let _ = project_service::update_project_status(pool, event.project_id, ProjectStatus::Online).await;
        } else {
            warn!(event_id = event.id, entry_service = %project.entry_service, "容器未运行，将事件修正为 failed");
            let _ = update_event(pool, event.id, LifecycleStatus::Failed, Some("容器未运行".to_string())).await;
            let _ = project_service::update_project_status(pool, event.project_id, ProjectStatus::Offline).await;
        }
    }

    Ok(())
}
