use sqlx::PgPool;

use crate::error::{AppError, AppResult};

use super::model::{Project, ProjectRequest, ProjectStatus};

/// 校验项目名称是否符合规范
fn validate_name(name: &str) -> AppResult<()> {
    if name.is_empty() || name.len() > 64 {
        return Err(AppError::BadRequest("项目名长度必须在 1-64 之间".into()));
    }
    if !name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        return Err(AppError::BadRequest("项目名只能包含小写字母、数字和横线".into()));
    }
    Ok(())
}

/// 校验域名是否合法
fn validate_domain(domain: &str) -> AppResult<()> {
    if domain.is_empty() || domain.len() > 255 {
        return Err(AppError::BadRequest("域名长度必须在 1-255 之间".into()));
    }
    Ok(())
}

/// 查询所有项目，支持按状态筛选
pub async fn list_projects(pool: &PgPool, status: Option<ProjectStatus>) -> AppResult<Vec<Project>> {
    let projects = match status {
        Some(s) => sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE status = $1 ORDER BY created_at DESC")
            .bind(s)
            .fetch_all(pool)
            .await?,
        None => sqlx::query_as::<_, Project>("SELECT * FROM projects ORDER BY created_at DESC")
            .fetch_all(pool)
            .await?,
    };
    Ok(projects)
}

/// 根据 ID 查询项目
pub async fn get_project(pool: &PgPool, id: i32) -> AppResult<Project> {
    let project = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?;

    project.ok_or_else(|| AppError::NotFound(format!("项目 {} 不存在", id)))
}

/// 注册新项目
pub async fn create_project(pool: &PgPool, req: ProjectRequest) -> AppResult<Project> {
    validate_name(&req.name)?;
    validate_domain(&req.domain)?;

    // 检查 name 唯一性
    let exists: Option<i32> = sqlx::query_scalar("SELECT id FROM projects WHERE name = $1")
        .bind(&req.name)
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        return Err(AppError::Conflict(format!("项目名 {} 已存在", req.name)));
    }

    // 检查 domain 唯一性
    let exists: Option<i32> = sqlx::query_scalar("SELECT id FROM projects WHERE domain = $1")
        .bind(&req.domain)
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        return Err(AppError::Conflict(format!("域名 {} 已存在", req.domain)));
    }

    let project = sqlx::query_as::<_, Project>(
        r#"
        INSERT INTO projects (
            name, display_name, domain, extra_domains, entry_service, entry_port,
            health_path, dependencies, status, compose_file_path, description
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *
        "#,
    )
    .bind(&req.name)
    .bind(&req.display_name)
    .bind(&req.domain)
    .bind(serde_json::to_value(&req.extra_domains)?)
    .bind(&req.entry_service)
    .bind(req.entry_port)
    .bind(&req.health_path)
    .bind(serde_json::to_value(&req.dependencies)?)
    .bind(&req.status)
    .bind(&req.compose_file_path)
    .bind(&req.description)
    .fetch_one(pool)
    .await?;

    Ok(project)
}

/// 更新项目信息
pub async fn update_project(pool: &PgPool, id: i32, req: ProjectRequest) -> AppResult<Project> {
    validate_name(&req.name)?;
    validate_domain(&req.domain)?;

    let exists: Option<i32> = sqlx::query_scalar("SELECT id FROM projects WHERE name = $1 AND id != $2")
        .bind(&req.name)
        .bind(id)
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        return Err(AppError::Conflict(format!("项目名 {} 已存在", req.name)));
    }

    let exists: Option<i32> = sqlx::query_scalar("SELECT id FROM projects WHERE domain = $1 AND id != $2")
        .bind(&req.domain)
        .bind(id)
        .fetch_optional(pool)
        .await?;
    if exists.is_some() {
        return Err(AppError::Conflict(format!("域名 {} 已存在", req.domain)));
    }

    let project = sqlx::query_as::<_, Project>(
        r#"
        UPDATE projects SET
            name = $1,
            display_name = $2,
            domain = $3,
            extra_domains = $4,
            entry_service = $5,
            entry_port = $6,
            health_path = $7,
            dependencies = $8,
            status = $9,
            compose_file_path = $10,
            description = $11
        WHERE id = $12
        RETURNING *
        "#,
    )
    .bind(&req.name)
    .bind(&req.display_name)
    .bind(&req.domain)
    .bind(serde_json::to_value(&req.extra_domains)?)
    .bind(&req.entry_service)
    .bind(req.entry_port)
    .bind(&req.health_path)
    .bind(serde_json::to_value(&req.dependencies)?)
    .bind(&req.status)
    .bind(&req.compose_file_path)
    .bind(&req.description)
    .bind(id)
    .fetch_optional(pool)
    .await?;

    project.ok_or_else(|| AppError::NotFound(format!("项目 {} 不存在", id)))
}

/// 注销项目（标记为 deprecated）
pub async fn unregister_project(pool: &PgPool, id: i32) -> AppResult<()> {
    let result = sqlx::query("UPDATE projects SET status = 'deprecated' WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("项目 {} 不存在", id)));
    }

    Ok(())
}

/// 更新项目状态
pub async fn update_project_status(pool: &PgPool, id: i32, status: ProjectStatus) -> AppResult<Project> {
    let project = sqlx::query_as::<_, Project>("UPDATE projects SET status = $1 WHERE id = $2 RETURNING *")
        .bind(&status)
        .bind(id)
        .fetch_optional(pool)
        .await?;

    project.ok_or_else(|| AppError::NotFound(format!("项目 {} 不存在", id)))
}
