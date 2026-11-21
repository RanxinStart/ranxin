use super::model::{ConnectionTarget, McpService, McpTool, ServiceRequest};
use crate::modules::{oauth::model::Resource, project::model::Project};
use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
};
use serde_json::json;
use sqlx::{PgConnection, PgPool};
use url::Url;

const SELECT_SERVICE: &str = "SELECT s.*, p.name AS project_name, \
    (SELECT COUNT(*) FROM mcp_tools t WHERE t.service_id=s.id) AS tool_count \
    FROM mcp_services s JOIN projects p ON p.id=s.project_id";

pub async fn list(pool: &PgPool) -> AppResult<Vec<McpService>> {
    Ok(
        sqlx::query_as(&format!("{SELECT_SERVICE} ORDER BY s.name, s.id"))
            .fetch_all(pool)
            .await?,
    )
}
pub async fn get(pool: &PgPool, id: i64) -> AppResult<McpService> {
    sqlx::query_as(&format!("{SELECT_SERVICE} WHERE s.id=$1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("MCP 服务不存在".into()))
}
pub async fn tools(pool: &PgPool, service_id: Option<i64>) -> AppResult<Vec<McpTool>> {
    Ok(sqlx::query_as(
        "SELECT t.*, s.name AS service_name, s.server_name, \
        s.enabled AS service_enabled, (s.sync_status <> 'ok') AS snapshot_stale \
        FROM mcp_tools t JOIN mcp_services s ON s.id=t.service_id \
        WHERE ($1::bigint IS NULL OR t.service_id=$1) ORDER BY s.server_name, t.name LIMIT 1000",
    )
    .bind(service_id)
    .fetch_all(pool)
    .await?)
}

/// Validate names and public metadata only. Registration performs no network I/O.
pub fn normalize(request: &ServiceRequest, project: &Project) -> AppResult<ServiceRequest> {
    let mut r = request.clone();
    r.name = r.name.trim().to_owned();
    r.server_name = r.server_name.trim().to_owned();
    r.target = r.target.trim().to_ascii_lowercase();
    r.description = r
        .description
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned);
    if r.name.is_empty() || r.name.chars().count() > 128 {
        return Err(AppError::BadRequest("服务名称须为 1–128 个字符".into()));
    }
    if r.server_name.is_empty()
        || r.server_name.len() > 64
        || !r
            .server_name
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_')
        || !r.server_name.as_bytes()[0].is_ascii_lowercase()
    {
        return Err(AppError::BadRequest(
            "客户端标识须以小写字母开头，只包含小写字母、数字、- 或 _，最多 64 字符".into(),
        ));
    }
    if r.target.len() > 64
        || !r
            .target
            .bytes()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-' || c == b'_')
    {
        return Err(AppError::BadRequest(
            "target 只允许字母、数字、- 或 _，最多 64 字符".into(),
        ));
    }
    if r.description
        .as_ref()
        .is_some_and(|s| s.chars().count() > 2000)
    {
        return Err(AppError::BadRequest("说明不能超过 2000 个字符".into()));
    }
    r.endpoint = validate_url(&r.endpoint, project)?;
    r.resource = validate_url(&r.resource, project)?;
    if r.resource == "https://skill.ranxin.cc/mcp/" {
        r.resource.pop();
    }
    Ok(r)
}
fn validate_url(value: &str, project: &Project) -> AppResult<String> {
    let bad = || {
        AppError::BadRequest(
            "入口与 resource 必须是所属项目域名下的 HTTPS /mcp 地址，不带凭证、端口、查询或片段"
                .into(),
        )
    };
    if value.len() > 2048 || value.contains('\\') {
        return Err(bad());
    }
    let url = Url::parse(value.trim()).map_err(|_| bad())?;
    let host = url.domain().ok_or_else(bad)?;
    let allowed = host.eq_ignore_ascii_case(&project.domain)
        || project.extra_domains.as_array().is_some_and(|domains| {
            domains
                .iter()
                .filter_map(|v| v.as_str())
                .any(|d| host.eq_ignore_ascii_case(d))
        });
    if !allowed
        || url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || !(url.path() == "/mcp" || url.path().starts_with("/mcp/"))
        || url.path().contains('%')
        || url.path().contains("//")
    {
        return Err(bad());
    }
    Ok(url.to_string())
}
pub(crate) fn conflict(error: sqlx::Error) -> AppError {
    if error
        .as_database_error()
        .and_then(|e| e.code())
        .is_some_and(|code| code == "23505")
    {
        AppError::Conflict("客户端标识或 endpoint + target 已登记".into())
    } else {
        error.into()
    }
}

async fn audit(
    connection: &mut PgConnection,
    ctx: &AuditContext,
    action: &str,
    id: i64,
    before: Option<&McpService>,
    after: &ServiceRequest,
) -> AppResult<()> {
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,before_state,after_state,operator,ip_address,success) \
        VALUES($1,'mcp_service',$2,$3,$4,$5,$6,true)")
        .bind(action).bind(id.to_string()).bind(before.map(|s| json!(s)))
        .bind(json!(after)).bind(&ctx.operator).bind(&ctx.ip_address).execute(connection).await?;
    Ok(())
}
pub async fn create(
    pool: &PgPool,
    request: ServiceRequest,
    ctx: &AuditContext,
) -> AppResult<McpService> {
    let mut tx = pool.begin().await?;
    let project = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id=$1 FOR SHARE")
        .bind(request.project_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound("归属项目不存在，请先登记项目".into()))?;
    let r = normalize(&request, &project)?;
    let id: i64=sqlx::query_scalar("INSERT INTO mcp_services(project_id,name,server_name,endpoint,target,resource,enabled,description) \
        VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id")
        .bind(r.project_id).bind(&r.name).bind(&r.server_name).bind(&r.endpoint).bind(&r.target)
        .bind(&r.resource).bind(r.enabled).bind(&r.description).fetch_one(&mut *tx).await.map_err(conflict)?;
    audit(&mut tx, ctx, "mcp.service.create", id, None, &r).await?;
    tx.commit().await?;
    get(pool, id).await
}
pub async fn update(
    pool: &PgPool,
    id: i64,
    request: ServiceRequest,
    ctx: &AuditContext,
) -> AppResult<McpService> {
    let mut tx = pool.begin().await?;
    let before: McpService =
        sqlx::query_as(&format!("{SELECT_SERVICE} WHERE s.id=$1 FOR UPDATE OF s"))
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| AppError::NotFound("MCP 服务不存在".into()))?;
    let project = sqlx::query_as::<_, Project>("SELECT * FROM projects WHERE id=$1 FOR SHARE")
        .bind(request.project_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound("归属项目不存在".into()))?;
    let r = normalize(&request, &project)?;
    let changed = before.project_id != r.project_id
        || before.endpoint != r.endpoint
        || before.target != r.target
        || before.resource != r.resource;
    sqlx::query("UPDATE mcp_services SET project_id=$2,name=$3,server_name=$4,endpoint=$5,target=$6,resource=$7,enabled=$8,description=$9, \
        protocol_status=CASE WHEN $10 THEN 'unknown' ELSE protocol_status END, \
        authorization_status=CASE WHEN $10 THEN 'unknown' ELSE authorization_status END, \
        sync_status=CASE WHEN $10 THEN 'stale' ELSE sync_status END, updated_at=NOW() WHERE id=$1")
        .bind(id).bind(r.project_id).bind(&r.name).bind(&r.server_name).bind(&r.endpoint).bind(&r.target)
        .bind(&r.resource).bind(r.enabled).bind(&r.description).bind(changed)
        .execute(&mut *tx).await.map_err(conflict)?;
    audit(&mut tx, ctx, "mcp.service.update", id, Some(&before), &r).await?;
    tx.commit().await?;
    get(pool, id).await
}

pub async fn unregister(pool: &PgPool, id: i64, ctx: &AuditContext) -> AppResult<()> {
    let mut tx = pool.begin().await?;
    let before: McpService =
        sqlx::query_as(&format!("{SELECT_SERVICE} WHERE s.id=$1 FOR UPDATE OF s"))
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| AppError::NotFound("MCP 服务不存在".into()))?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,before_state,operator,ip_address,success) \
        VALUES('mcp.service.unregister','mcp_service',$1,$2,$3,$4,true)")
        .bind(id.to_string()).bind(json!(before)).bind(&ctx.operator).bind(&ctx.ip_address)
        .execute(&mut *tx).await?;
    sqlx::query("DELETE FROM mcp_services WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// Compatibility targets come from the authorization configuration, not another URL list.
pub fn configured_targets(resources: &[Resource]) -> Vec<ConnectionTarget> {
    let mut targets = Vec::new();
    for (index, r) in resources.iter().enumerate() {
        let families = [
            ("blog:read", "doc", "博客文档", ""),
            ("photo:read", "photo", "照片日记", "photo"),
            ("memory:read", "memory", "记忆中枢", ""),
            ("skill:read", "skill", "Ranxin 技能库", ""),
        ];
        let mut found = false;
        for (scope, name, label, target) in families {
            if !r.scopes.iter().any(|s| s == scope) {
                continue;
            }
            found = true;
            targets.push(ConnectionTarget {
                value: format!("configured-{index}-{name}"),
                label: label.into(),
                desc: "来自现有 OAuth 资源配置；尚未登记，不代表服务健康状态".into(),
                endpoint: r.resource.clone(),
                resource: r.resource.clone(),
                target: target.into(),
                server_name: format!("ranxin-{name}"),
                registered: false,
            });
        }
        if !found {
            targets.push(ConnectionTarget {
                value: format!("configured-{index}"),
                label: r.name.clone(),
                desc: "来自现有 OAuth 资源配置；target 未推断，请按服务约定核对".into(),
                endpoint: r.resource.clone(),
                resource: r.resource.clone(),
                target: String::new(),
                server_name: format!("ranxin-mcp-{index}"),
                registered: false,
            });
        }
    }
    targets
}
pub async fn connection_targets(
    pool: &PgPool,
    resources: &[Resource],
) -> AppResult<Vec<ConnectionTarget>> {
    let registered = list(pool).await?;
    let same_route = |endpoint: &str, target: &str, s: &McpService| {
        endpoint.trim_end_matches('/') == s.endpoint.trim_end_matches('/') && target == s.target
    };
    let mut targets: Vec<_> = configured_targets(resources)
        .into_iter()
        .filter(|t| {
            !registered
                .iter()
                .any(|s| same_route(&t.endpoint, &t.target, s))
        })
        .collect();
    targets.extend(registered.into_iter().filter(|s| s.enabled).map(|s| {
        ConnectionTarget {
            value: format!("service-{}", s.id),
            label: s.name,
            desc: s
                .description
                .unwrap_or_else(|| "已登记的项目 MCP 入口".into()),
            endpoint: s.endpoint,
            target: s.target,
            resource: s.resource,
            server_name: s.server_name,
            registered: true,
        }
    }));
    Ok(targets)
}
