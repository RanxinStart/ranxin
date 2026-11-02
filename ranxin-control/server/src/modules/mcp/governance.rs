use super::security::{self, Credential, Subject};
use crate::{
    error::{AppError, AppResult},
    extractors::AuditContext,
    modules::{
        auth::model::AuthUser,
        oauth::{model::Resource, service as oauth},
    },
    state::AppState,
};
use axum::{
    extract::{Extension, Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use sqlx::FromRow;
use uuid::Uuid;

fn admin(u: &AuthUser) -> AppResult<()> {
    if u.role != "super_admin" {
        Err(AppError::Forbidden("需要超级管理员权限".into()))
    } else {
        Ok(())
    }
}
pub fn runtime_auth(state: &AppState, h: &HeaderMap) -> AppResult<()> {
    use subtle::ConstantTimeEq;
    let key = h
        .get("x-runtime-key")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if !bool::from(key.as_bytes().ct_eq(state.runtime_key.as_bytes())) {
        return Err(security::denied());
    }
    Ok(())
}
#[derive(Clone, Serialize, Deserialize, FromRow)]
pub struct Profile {
    pub id: i64,
    pub slug: String,
    pub name: String,
    pub description: String,
    pub enabled: bool,
    pub created_at: chrono::DateTime<Utc>,
    pub updated_at: chrono::DateTime<Utc>,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProfileRequest {
    pub slug: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub enabled: bool,
    #[serde(default)]
    pub tool_ids: Vec<i64>,
}
pub async fn profile_resource(state: &AppState, pid: i64) -> AppResult<String> {
    let slug: Option<String> =
        sqlx::query_scalar("SELECT slug FROM mcp_profiles WHERE id=$1 AND enabled")
            .bind(pid)
            .fetch_optional(&state.pool)
            .await?;
    Ok(format!(
        "{}/mcp/profiles/{}",
        state.config.oauth_issuer,
        slug.ok_or_else(security::forbidden)?
    ))
}
pub async fn resources(state: &AppState) -> AppResult<Vec<Resource>> {
    let mut result = state.config.oauth_resources.clone();
    let rows:Vec<(String,String,Vec<String>)>=sqlx::query_as("SELECT s.name,s.resource,ARRAY(SELECT DISTINCT unnest(t.required_scopes) FROM mcp_tools t WHERE t.service_id=s.id AND t.enabled) FROM mcp_services s WHERE s.enabled").fetch_all(&state.pool).await?;
    for (name, resource, scopes) in rows {
        if let Some(r) = result.iter_mut().find(|r| r.resource == resource) {
            r.scopes.extend(scopes);
            r.scopes.sort();
            r.scopes.dedup();
        } else if !scopes.is_empty() {
            result.push(Resource {
                name,
                resource,
                scopes,
            });
        }
    }
    for p in sqlx::query_as::<_, Profile>("SELECT * FROM mcp_profiles WHERE enabled ORDER BY slug")
        .fetch_all(&state.pool)
        .await?
    {
        let scopes:Vec<String>=sqlx::query_scalar("SELECT DISTINCT unnest(t.required_scopes) FROM mcp_profile_tools pt JOIN mcp_tools t ON t.id=pt.tool_id JOIN mcp_services s ON s.id=t.service_id WHERE pt.profile_id=$1 AND t.enabled AND s.enabled AND s.sync_status='ok'").bind(p.id).fetch_all(&state.pool).await?;
        if !scopes.is_empty() {
            result.push(Resource {
                name: p.name,
                resource: format!("{}/mcp/profiles/{}", state.config.oauth_issuer, p.slug),
                scopes,
            });
        }
    }
    Ok(result)
}
pub async fn list_profiles(State(state): State<AppState>) -> AppResult<Json<Value>> {
    let mut data = Vec::new();
    for p in sqlx::query_as::<_, Profile>("SELECT * FROM mcp_profiles ORDER BY slug")
        .fetch_all(&state.pool)
        .await?
    {
        let ids: Vec<i64> = sqlx::query_scalar(
            "SELECT tool_id FROM mcp_profile_tools WHERE profile_id=$1 ORDER BY tool_id",
        )
        .bind(p.id)
        .fetch_all(&state.pool)
        .await?;
        let mut v = json!(p);
        v["tool_ids"] = json!(ids);
        v["endpoint"] = json!(format!(
            "{}/mcp/profiles/{}",
            state.config.oauth_issuer, p.slug
        ));
        data.push(v);
    }
    Ok(Json(json!({"success":true,"data":data})))
}
fn validate_profile(p: &ProfileRequest) -> AppResult<()> {
    if p.slug.is_empty()
        || p.slug.len() > 48
        || !p.slug.as_bytes()[0].is_ascii_lowercase()
        || !p
            .slug
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        || p.name.trim().is_empty()
        || p.name.chars().count() > 128
        || p.description.chars().count() > 2000
        || p.tool_ids.len() > 500
    {
        return Err(AppError::BadRequest(
            "工具组名称、标识或工具数量无效".into(),
        ));
    }
    Ok(())
}
async fn save_profile(
    state: &AppState,
    id: Option<i64>,
    p: ProfileRequest,
    ctx: &AuditContext,
) -> AppResult<Value> {
    validate_profile(&p)?;
    let mut tx = state.pool.begin().await?;
    let before: Option<Value> = if let Some(id) = id {
        Some(json!(sqlx::query_as::<_, Profile>(
            "SELECT * FROM mcp_profiles WHERE id=$1 FOR UPDATE"
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound("工具组不存在".into()))?))
    } else {
        None
    };
    let pid = if let Some(id) = id {
        sqlx::query("UPDATE mcp_profiles SET slug=$2,name=$3,description=$4,enabled=$5,updated_at=NOW() WHERE id=$1").bind(id).bind(&p.slug).bind(p.name.trim()).bind(&p.description).bind(p.enabled).execute(&mut *tx).await.map_err(super::service::conflict)?;
        id
    } else {
        sqlx::query_scalar("INSERT INTO mcp_profiles(slug,name,description,enabled) VALUES($1,$2,$3,$4) RETURNING id").bind(&p.slug).bind(p.name.trim()).bind(&p.description).bind(p.enabled).fetch_one(&mut *tx).await.map_err(super::service::conflict)?
    };
    let mut ids = p.tool_ids.clone();
    ids.sort();
    ids.dedup();
    let count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM mcp_tools WHERE id=ANY($1)")
        .bind(&ids)
        .fetch_one(&mut *tx)
        .await?;
    if count != ids.len() as i64 {
        return Err(AppError::BadRequest("存在无效工具".into()));
    }
    sqlx::query("DELETE FROM mcp_profile_tools WHERE profile_id=$1")
        .bind(pid)
        .execute(&mut *tx)
        .await?;
    for tid in ids {
        sqlx::query("INSERT INTO mcp_profile_tools(profile_id,tool_id) VALUES($1,$2)")
            .bind(pid)
            .bind(tid)
            .execute(&mut *tx)
            .await?;
    }
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,before_state,after_state,operator,success) VALUES('mcp.profile.save','mcp_profile',$1,$2,$3,$4,true)").bind(pid.to_string()).bind(before).bind(json!({"slug":p.slug,"tool_ids":p.tool_ids,"enabled":p.enabled})).bind(&ctx.operator).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(json!({"id":pid}))
}
pub async fn create_profile(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    ctx: AuditContext,
    Json(p): Json<ProfileRequest>,
) -> AppResult<impl IntoResponse> {
    admin(&u)?;
    Ok((
        StatusCode::CREATED,
        Json(json!({"success":true,"data":save_profile(&s,None,p,&ctx).await?})),
    ))
}
pub async fn update_profile(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
    Json(p): Json<ProfileRequest>,
) -> AppResult<Json<Value>> {
    admin(&u)?;
    Ok(Json(
        json!({"success":true,"data":save_profile(&s,Some(id),p,&ctx).await?}),
    ))
}
pub async fn delete_profile(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
) -> AppResult<Json<Value>> {
    admin(&u)?;
    let mut tx = s.pool.begin().await?;
    let r = sqlx::query("DELETE FROM mcp_profiles WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    if r.rows_affected() == 0 {
        return Err(AppError::NotFound("工具组不存在".into()));
    }
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,operator,success) VALUES('mcp.profile.delete','mcp_profile',$1,$2,true)").bind(id.to_string()).bind(ctx.operator).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"success":true})))
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ToolPolicy {
    pub required_scopes: Vec<String>,
    pub enabled: bool,
}
pub async fn update_tool(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
    Json(mut p): Json<ToolPolicy>,
) -> AppResult<Json<Value>> {
    admin(&u)?;
    p.required_scopes.sort();
    p.required_scopes.dedup();
    if p.required_scopes.len() > 16
        || p.required_scopes.iter().any(|v| {
            v.len() > 96
                || !v.contains(':')
                || !v
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b":-_./".contains(&b))
        })
    {
        return Err(AppError::BadRequest("scope 格式无效".into()));
    }
    if p.enabled && p.required_scopes.is_empty() {
        return Err(AppError::BadRequest("启用工具前必须声明权限映射".into()));
    }
    let mut tx = s.pool.begin().await?;
    let before: Option<(Vec<String>, bool)> =
        sqlx::query_as("SELECT required_scopes,enabled FROM mcp_tools WHERE id=$1 FOR UPDATE")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    let before = before.ok_or_else(|| AppError::NotFound("工具不存在".into()))?;
    sqlx::query("UPDATE mcp_tools SET required_scopes=$2,enabled=$3 WHERE id=$1")
        .bind(id)
        .bind(&p.required_scopes)
        .bind(p.enabled)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,before_state,after_state,operator,success) VALUES('mcp.tool.policy','mcp_tool',$1,$2,$3,$4,true)").bind(id.to_string()).bind(json!({"scopes":before.0,"enabled":before.1})).bind(json!({"scopes":p.required_scopes,"enabled":p.enabled})).bind(ctx.operator).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"success":true})))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SyncConfig {
    pub key_id: Option<i64>,
    pub interval_seconds: i32,
}
pub async fn configure_sync(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Path(id): Path<i64>,
    ctx: AuditContext,
    Json(p): Json<SyncConfig>,
) -> AppResult<Json<Value>> {
    admin(&u)?;
    if p.interval_seconds != 0 && !(60..=86400).contains(&p.interval_seconds) {
        return Err(AppError::BadRequest(
            "自动同步间隔须为 60–86400 秒，0 表示关闭".into(),
        ));
    }
    if let Some(k) = p.key_id {
        let key = security::key_by_id(&s, k).await?;
        if key.kind != "root" {
            return Err(AppError::BadRequest(
                "目录采集使用内部服务凭证引用，不分发其明文".into(),
            ));
        }
    }
    let mut tx = s.pool.begin().await?;
    let n=sqlx::query("UPDATE mcp_services SET sync_key_id=$2,sync_interval_seconds=$3,updated_at=NOW() WHERE id=$1").bind(id).bind(p.key_id).bind(p.interval_seconds).execute(&mut *tx).await?;
    if n.rows_affected() == 0 {
        return Err(AppError::NotFound("服务不存在".into()));
    }
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,after_state,operator,success) VALUES('mcp.sync.configure','mcp_service',$1,$2,$3,true)").bind(id.to_string()).bind(json!({"key_id":p.key_id,"interval_seconds":p.interval_seconds})).bind(ctx.operator).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"success":true})))
}
pub async fn enqueue(s: &AppState, sid: i64, uid: Option<i32>) -> AppResult<Uuid> {
    let service = super::service::get(&s.pool, sid).await?;
    let id = Uuid::new_v4();
    let inserted:Option<Uuid>=sqlx::query_scalar("INSERT INTO mcp_sync_jobs(id,service_id,requested_revision,requested_by) VALUES($1,$2,$3,$4) ON CONFLICT(service_id) WHERE status IN ('pending','running') DO NOTHING RETURNING id").bind(id).bind(sid).bind(service.updated_at).bind(uid).fetch_optional(&s.pool).await?;
    match inserted {
        Some(id) => Ok(id),
        None => Ok(sqlx::query_scalar(
            "SELECT id FROM mcp_sync_jobs WHERE service_id=$1 AND status IN ('pending','running')",
        )
        .bind(sid)
        .fetch_one(&s.pool)
        .await?),
    }
}
pub async fn sync(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Path(id): Path<i64>,
) -> AppResult<impl IntoResponse> {
    admin(&u)?;
    Ok((
        StatusCode::ACCEPTED,
        Json(json!({"success":true,"data":{"job_id":enqueue(&s,id,Some(u.user_id)).await?}})),
    ))
}
pub async fn jobs(State(s): State<AppState>) -> AppResult<Json<Value>> {
    let data: Vec<Value> = sqlx::query_scalar(
        "SELECT to_jsonb(j)-'lease_hash' FROM mcp_sync_jobs j ORDER BY created_at DESC LIMIT 100",
    )
    .fetch_all(&s.pool)
    .await?;
    Ok(Json(json!({"success":true,"data":data})))
}
#[derive(Clone, Serialize, Deserialize)]
pub struct RemotePlan {
    pub endpoint: String,
    pub host: String,
    pub resource: String,
    pub target: String,
    pub token: String,
}
pub async fn remote_plan(s: &AppState, sid: i64, token: String) -> AppResult<RemotePlan> {
    let (entry,port,endpoint,resource,target):(String,i32,String,String,String)=sqlx::query_as("SELECT p.entry_service,p.entry_port,s.endpoint,s.resource,s.target FROM mcp_services s JOIN projects p ON p.id=s.project_id WHERE s.id=$1").bind(sid).fetch_one(&s.pool).await?;
    if entry.is_empty()
        || entry.len() > 128
        || !entry
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        || !entry.contains('-')
        || !(1..=65535).contains(&port)
    {
        return Err(AppError::BadRequest("项目内部 Entry 地址无效".into()));
    }
    let public =
        url::Url::parse(&endpoint).map_err(|_| AppError::BadRequest("Endpoint 无效".into()))?;
    Ok(RemotePlan {
        endpoint: format!("http://{entry}:{port}{}", public.path()),
        host: public.host_str().unwrap_or("").into(),
        resource,
        target,
        token,
    })
}
#[derive(FromRow)]
struct Claimed {
    id: Uuid,
    service_id: i64,
}
pub async fn claim(State(s): State<AppState>, h: HeaderMap) -> AppResult<Json<Value>> {
    runtime_auth(&s, &h)?;
    sqlx::query("DELETE FROM mcp_delegations WHERE expires_at<NOW()-INTERVAL '1 minute'")
        .execute(&s.pool)
        .await?;
    sqlx::query("UPDATE mcp_calls SET execution_status='abandoned',completed_at=NOW(),error_code='runtime_interrupted' WHERE execution_status='pending' AND created_at<NOW()-INTERVAL '2 minutes'").execute(&s.pool).await?;
    sqlx::query("UPDATE mcp_sync_jobs SET status='failed',error_code='lease_expired',completed_at=NOW() WHERE status='running' AND lease_expires_at<NOW() AND attempts>=3").execute(&s.pool).await?;
    sqlx::query("INSERT INTO mcp_sync_jobs(id,service_id,requested_revision) SELECT gen_random_uuid(),s.id,s.updated_at FROM mcp_services s WHERE s.enabled AND s.sync_interval_seconds>=60 AND (s.last_sync_attempt_at IS NULL OR s.last_sync_attempt_at<NOW()-make_interval(secs=>s.sync_interval_seconds)) ON CONFLICT(service_id) WHERE status IN ('pending','running') DO NOTHING").execute(&s.pool).await?;
    let mut tx = s.pool.begin().await?;
    let job:Option<Claimed>=sqlx::query_as("SELECT id,service_id,requested_revision FROM mcp_sync_jobs WHERE status='pending' OR (status='running' AND lease_expires_at<NOW() AND attempts<3) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1").fetch_optional(&mut *tx).await?;
    let Some(job) = job else {
        return Ok(Json(json!({"data":null})));
    };
    let lease = oauth::secret();
    sqlx::query("UPDATE mcp_sync_jobs SET status='running',attempts=attempts+1,lease_hash=$2,lease_expires_at=NOW()+INTERVAL '90 seconds' WHERE id=$1").bind(job.id).bind(oauth::hash(&lease)).execute(&mut *tx).await?;
    sqlx::query("UPDATE mcp_services SET last_sync_attempt_at=NOW() WHERE id=$1")
        .bind(job.service_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    let config: Option<(Option<i64>, String, String, bool)> =
        sqlx::query_as("SELECT sync_key_id,resource,target,enabled FROM mcp_services WHERE id=$1")
            .bind(job.service_id)
            .fetch_optional(&s.pool)
            .await?;
    let result = async {
        let Some((Some(kid), resource, target, true)) = config else {
            return Err(AppError::BadRequest("sync_credential_missing".into()));
        };
        let key = security::key_by_id(&s, kid).await?;
        if key.kind != "root" {
            return Err(security::forbidden());
        }
        let subject = Subject {
            uid: key.subject_user_id,
            name: key.subject_name.clone(),
            client: format!("api-key:{}", key.id),
            role: key.role.clone(),
            key: Some(key),
            oauth_hash: None,
            scopes: vec![],
        };
        let token = security::mint(
            &s,
            &subject,
            Some(job.service_id),
            None,
            &resource,
            &target,
            "",
            &[],
            "catalog",
        )
        .await?;
        remote_plan(&s, job.service_id, token).await
    }
    .await;
    match result {
        Ok(plan) => Ok(Json(
            json!({"data":{"id":job.id,"lease":lease,"plan":plan}}),
        )),
        Err(_) => {
            fail_job(&s, job.id, "sync_credential_unavailable").await?;
            Ok(Json(json!({"data":null})))
        }
    }
}
pub async fn fail_job(s: &AppState, id: Uuid, code: &str) -> AppResult<()> {
    let mut tx = s.pool.begin().await?;
    let sid:Option<i64>=sqlx::query_scalar("UPDATE mcp_sync_jobs SET status='failed',error_code=$2,completed_at=NOW() WHERE id=$1 RETURNING service_id").bind(id).bind(code).fetch_optional(&mut *tx).await?;
    if let Some(sid) = sid {
        sqlx::query("UPDATE mcp_services SET sync_status='error',sync_error=$2 WHERE id=$1")
            .bind(sid)
            .bind(code)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(())
}
#[derive(Deserialize)]
pub struct Snapshot {
    pub lease: String,
    pub protocol_version: Option<String>,
    pub tools: Vec<Value>,
    pub error_code: Option<String>,
}
fn validate_tools(tools: &[Value]) -> AppResult<()> {
    let mut names = std::collections::HashSet::new();
    if tools.len() > 2000 {
        return Err(AppError::BadRequest("catalog_too_large".into()));
    }
    for t in tools {
        let name = t["name"].as_str().unwrap_or("");
        if name.is_empty()
            || name.len() > 128
            || !name
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
            || !names.insert(name)
            || t["inputSchema"]["type"] != "object"
            || serde_json::to_vec(t)?.len() > 1024 * 1024
        {
            return Err(AppError::BadRequest("invalid_tool_schema".into()));
        }
    }
    Ok(())
}
pub async fn snapshot(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(p): Json<Snapshot>,
) -> AppResult<Json<Value>> {
    runtime_auth(&s, &h)?;
    let mut tx = s.pool.begin().await?;
    let job:Option<(i64,chrono::DateTime<Utc>)>=sqlx::query_as("SELECT service_id,requested_revision FROM mcp_sync_jobs WHERE id=$1 AND status='running' AND lease_hash=$2 AND lease_expires_at>NOW() FOR UPDATE").bind(id).bind(oauth::hash(&p.lease)).fetch_optional(&mut *tx).await?;
    let (sid, revision) = job.ok_or_else(security::denied)?;
    let current: chrono::DateTime<Utc> =
        sqlx::query_scalar("SELECT updated_at FROM mcp_services WHERE id=$1 FOR UPDATE")
            .bind(sid)
            .fetch_one(&mut *tx)
            .await?;
    if current != revision {
        drop(tx);
        fail_job(&s, id, "configuration_changed").await?;
        return Ok(Json(json!({"success":false})));
    }
    if p.error_code.is_some() {
        drop(tx);
        fail_job(&s, id, "remote_sync_failed").await?;
        return Ok(Json(json!({"success":true})));
    }
    validate_tools(&p.tools)?;
    let service = super::service::get(&s.pool, sid).await?;
    let resource = oauth::resolve_resource(&s, &service.resource)
        .await
        .unwrap_or(Resource {
            name: service.name.clone(),
            resource: service.resource.clone(),
            scopes: vec![],
        });
    let mut names = Vec::new();
    for t in &p.tools {
        let name = t["name"].as_str().unwrap();
        names.push(name.to_owned());
        let hash = hex::encode(Sha256::digest(serde_json::to_vec(
            &json!({"input":t["inputSchema"],"output":t["outputSchema"]}),
        )?));
        let scopes: Vec<String> = security::builtin_scope(name, &service.target, &resource)
            .map(|s| vec![s.to_owned()])
            .unwrap_or_default();
        sqlx::query("INSERT INTO mcp_tools(service_id,name,title,description,input_schema,output_schema,annotations,required_scopes,schema_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(service_id,name) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,input_schema=EXCLUDED.input_schema,output_schema=EXCLUDED.output_schema,annotations=EXCLUDED.annotations,enabled=CASE WHEN mcp_tools.schema_hash<>'' AND mcp_tools.schema_hash<>EXCLUDED.schema_hash THEN false ELSE mcp_tools.enabled END,schema_hash=EXCLUDED.schema_hash,synced_at=NOW()")
            .bind(sid).bind(name).bind(t["title"].as_str()).bind(t["description"].as_str()).bind(&t["inputSchema"]).bind(t.get("outputSchema")).bind(t.get("annotations").cloned().unwrap_or(json!({}))).bind(scopes).bind(hash).execute(&mut *tx).await?;
    }
    sqlx::query("DELETE FROM mcp_tools WHERE service_id=$1 AND NOT(name=ANY($2))")
        .bind(sid)
        .bind(&names)
        .execute(&mut *tx)
        .await?;
    sqlx::query("UPDATE mcp_services SET protocol_status='ok',authorization_status='ok',sync_status='ok',sync_error=NULL,last_synced_at=NOW(),protocol_version=$2 WHERE id=$1").bind(sid).bind(&p.protocol_version).execute(&mut *tx).await?;
    sqlx::query("UPDATE mcp_sync_jobs SET status='succeeded',completed_at=NOW() WHERE id=$1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    sqlx::query("INSERT INTO audit_logs(action,target_type,target_id,after_state,operator,success) VALUES('mcp.snapshot.sync','mcp_service',$1,$2,'mcp-runtime',true)").bind(sid.to_string()).bind(json!({"tool_count":names.len(),"protocol_version":p.protocol_version})).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(Json(json!({"success":true})))
}

#[derive(Clone, Serialize, FromRow)]
pub struct ProfileTool {
    pub id: i64,
    pub service_id: i64,
    pub server_name: String,
    pub name: String,
    pub title: Option<String>,
    pub description: Option<String>,
    pub input_schema: Value,
    pub output_schema: Option<Value>,
    pub annotations: Value,
    pub required_scopes: Vec<String>,
    pub resource: String,
    pub target: String,
}
pub fn tool_alias(t: &ProfileTool) -> String {
    let v = format!("{}__{}", t.server_name, t.name);
    if v.len() <= 128 {
        v
    } else {
        format!(
            "{}_{}",
            &v[..108],
            &hex::encode(Sha256::digest(v.as_bytes()))[..16]
        )
    }
}
pub fn permits(subject: &Subject, profile_resource: &str, t: &ProfileTool) -> bool {
    !t.required_scopes.is_empty()
        && t.required_scopes.iter().all(|scope| {
            subject.allows(&t.resource, &t.target, scope)
                || subject.allows(profile_resource, "", scope)
        })
}
#[derive(Deserialize)]
pub struct PlanRequest {
    pub profile: String,
    pub credential: Credential,
    pub method: String,
    #[serde(default)]
    pub tool: String,
    #[serde(default)]
    pub query: String,
}
pub async fn plan(
    State(s): State<AppState>,
    h: HeaderMap,
    Json(p): Json<PlanRequest>,
) -> AppResult<Json<Value>> {
    runtime_auth(&s, &h)?;
    let profile =
        sqlx::query_as::<_, Profile>("SELECT * FROM mcp_profiles WHERE slug=$1 AND enabled")
            .bind(&p.profile)
            .fetch_optional(&s.pool)
            .await?
            .ok_or_else(|| AppError::NotFound("工具组不可用".into()))?;
    let resource = profile_resource(&s, profile.id).await?;
    let subject = match security::subject(&s, &p.credential, &resource, "").await {
        Ok(s) => s,
        Err(e) => {
            if p.method == "tools/call" {
                record_denial(&s, Some(profile.id), &p.tool, "unverified", "unknown").await?;
            }
            return Err(e);
        }
    };
    let tools=sqlx::query_as::<_,ProfileTool>("SELECT t.id,t.service_id,s.server_name,t.name,t.title,t.description,t.input_schema,t.output_schema,t.annotations,t.required_scopes,s.resource,s.target FROM mcp_profile_tools pt JOIN mcp_tools t ON t.id=pt.tool_id JOIN mcp_services s ON s.id=t.service_id WHERE pt.profile_id=$1 AND s.enabled AND s.sync_status='ok' AND t.enabled ORDER BY s.server_name,t.name").bind(profile.id).fetch_all(&s.pool).await?;
    let mut aliases = std::collections::HashSet::new();
    if tools.iter().any(|t| !aliases.insert(tool_alias(t))) {
        return Err(AppError::BadRequest(
            "工具命名空间冲突，请调整服务标识".into(),
        ));
    }
    let permitted: Vec<_> = tools
        .iter()
        .filter(|t| permits(&subject, &resource, t))
        .collect();
    if p.method == "tools/call" {
        let Some(t) = permitted.iter().find(|t| tool_alias(t) == p.tool) else {
            record_denial(
                &s,
                Some(profile.id),
                &p.tool,
                &subject.name,
                &subject.client,
            )
            .await?;
            return Err(security::forbidden());
        };
        let token = security::mint(
            &s,
            &subject,
            Some(t.service_id),
            Some(profile.id),
            &t.resource,
            &t.target,
            &t.name,
            &t.required_scopes,
            "execution",
        )
        .await?;
        let id = Uuid::new_v4();
        let completion = oauth::secret();
        let remote = remote_plan(&s, t.service_id, token).await?;
        sqlx::query("INSERT INTO mcp_calls(id,profile_id,service_id,tool_name,subject_name,client_id,authorization_status,execution_status,completion_hash) VALUES($1,$2,$3,$4,$5,$6,'allowed','pending',$7)")
            .bind(id).bind(profile.id).bind(t.service_id).bind(&p.tool).bind(&subject.name).bind(&subject.client).bind(oauth::hash(&completion)).execute(&s.pool).await?;
        return Ok(Json(
            json!({"data":{"resource":resource,"client_id":subject.client,"subject":subject.name,"remote":remote,"tool":t.name,"schema":t.input_schema,"call_id":id,"completion":completion}}),
        ));
    }
    if !matches!(
        p.method.as_str(),
        "tools/list"
            | "tools/search"
            | "initialize"
            | "server/discover"
            | "ping"
            | "notifications/initialized"
            | "transport"
    ) {
        return Err(AppError::BadRequest("不支持的 MCP 方法".into()));
    }
    let q = p.query.to_lowercase();
    let defs:Vec<_>=permitted.into_iter().filter(|t|q.is_empty()||format!("{} {} {}",t.name,t.title.as_deref().unwrap_or(""),t.description.as_deref().unwrap_or("")).to_lowercase().contains(&q)).map(|t|{let mut v=json!({"name":tool_alias(t),"title":t.title,"description":t.description,"inputSchema":t.input_schema,"annotations":t.annotations});if let Some(o)=&t.output_schema{v["outputSchema"]=o.clone();}v}).collect();
    Ok(Json(
        json!({"data":{"resource":resource,"tools":defs,"subject":subject.name,"client_id":subject.client}}),
    ))
}
async fn record_denial(
    s: &AppState,
    pid: Option<i64>,
    tool: &str,
    subject: &str,
    client: &str,
) -> AppResult<()> {
    sqlx::query("INSERT INTO mcp_calls(id,profile_id,tool_name,subject_name,client_id,authorization_status,execution_status,error_code,completed_at) VALUES($1,$2,$3,$4,$5,'denied','skipped','permission_denied',NOW())").bind(Uuid::new_v4()).bind(pid).bind(tool.chars().take(200).collect::<String>()).bind(subject).bind(client).execute(&s.pool).await?;
    Ok(())
}
#[derive(Deserialize)]
pub struct Completion {
    pub token: String,
    pub status: String,
    pub duration_ms: i64,
    pub error_code: Option<String>,
}
pub async fn complete(
    State(s): State<AppState>,
    h: HeaderMap,
    Path(id): Path<Uuid>,
    Json(p): Json<Completion>,
) -> AppResult<Json<Value>> {
    runtime_auth(&s, &h)?;
    if !matches!(p.status.as_str(), "succeeded" | "failed" | "cancelled") {
        return Err(AppError::BadRequest("执行状态无效".into()));
    }
    let code = p
        .error_code
        .filter(|c| c.len() <= 64 && c.bytes().all(|b| b.is_ascii_lowercase() || b == b'_'));
    let n=sqlx::query("UPDATE mcp_calls SET execution_status=$3,duration_ms=$4,error_code=$5,completed_at=NOW() WHERE id=$1 AND completion_hash=$2 AND execution_status='pending'").bind(id).bind(oauth::hash(&p.token)).bind(&p.status).bind(p.duration_ms.clamp(0,120000)).bind(code).execute(&s.pool).await?;
    if n.rows_affected() == 0 {
        return Err(security::denied());
    }
    Ok(Json(json!({"success":true})))
}
#[derive(Deserialize)]
pub struct CallQuery {
    #[serde(default)]
    pub offset: i64,
    #[serde(default = "call_limit")]
    pub limit: i64,
    pub status: Option<String>,
}
fn call_limit() -> i64 {
    50
}
pub async fn calls(
    State(s): State<AppState>,
    Extension(u): Extension<AuthUser>,
    Query(q): Query<CallQuery>,
) -> AppResult<Json<Value>> {
    let subject = if u.role == "super_admin" {
        None
    } else {
        Some(u.username)
    };
    let rows:Vec<Value>=sqlx::query_scalar("SELECT to_jsonb(c)-'completion_hash' FROM mcp_calls c WHERE ($1::text IS NULL OR subject_name=$1) AND ($2::text IS NULL OR execution_status=$2) ORDER BY created_at DESC LIMIT $3 OFFSET $4").bind(subject).bind(q.status).bind(q.limit.clamp(1,200)).bind(q.offset.clamp(0,100000)).fetch_all(&s.pool).await?;
    Ok(Json(json!({"success":true,"data":rows})))
}
pub async fn authorize(
    State(s): State<AppState>,
    Json(p): Json<security::AuthorizeRequest>,
) -> AppResult<Json<Value>> {
    Ok(Json(security::authorize(&s, p).await?))
}
pub async fn backend_verify(
    State(s): State<AppState>,
    Json(p): Json<security::BackendRequest>,
) -> AppResult<Json<Value>> {
    Ok(Json(security::backend_verify(&s, p).await?))
}
pub async fn runtime_info(State(s): State<AppState>, h: HeaderMap) -> AppResult<Json<Value>> {
    runtime_auth(&s, &h)?;
    Ok(Json(json!({"issuer":s.config.oauth_issuer})))
}
