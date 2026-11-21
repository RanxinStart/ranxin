use crate::modules::{
    api_key::service::KeyIdentity,
    oauth::{model::Resource, service as oauth},
};
use crate::{
    error::{AppError, AppResult},
    state::AppState,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::FromRow;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Credential {
    pub kind: String,
    pub value: String,
}
#[derive(Clone)]
pub struct Subject {
    pub key: Option<KeyIdentity>,
    pub oauth_hash: Option<String>,
    pub uid: Option<i32>,
    pub name: String,
    pub client: String,
    pub role: String,
    pub scopes: Vec<String>,
}
impl Subject {
    pub fn allows(&self, resource: &str, target: &str, scope: &str) -> bool {
        if self.role == "viewer" && !scope.is_empty() && !scope.ends_with(":read") {
            return false;
        }
        if let Some(key) = &self.key {
            key.allows(resource, target, scope)
        } else {
            scope.is_empty() || self.scopes.iter().any(|s| s == scope)
        }
    }
}
pub fn denied() -> AppError {
    AppError::Unauthorized("凭证无效、已撤销或已到期".into())
}
pub fn forbidden() -> AppError {
    AppError::Forbidden("没有目标资源或工具权限".into())
}

pub async fn subject(
    state: &AppState,
    c: &Credential,
    resource: &str,
    target: &str,
) -> AppResult<Subject> {
    match c.kind.as_str() {
        "api_key" => {
            let k = crate::modules::api_key::service::authenticate_key(
                &state.pool,
                &c.value,
                None,
                state.config.aes_key.as_ref(),
            )
            .await?
            .ok_or_else(denied)?;
            if !k.allows(resource, target, "") {
                return Err(forbidden());
            }
            Ok(Subject {
                uid: k.subject_user_id,
                name: k.subject_name.clone(),
                client: format!("api-key:{}", k.id),
                role: k.role.clone(),
                scopes: vec![],
                key: Some(k),
                oauth_hash: None,
            })
        }
        "oauth" => subject_oauth(state, &oauth::hash(&c.value), resource).await,
        _ => Err(denied()),
    }
}
pub async fn subject_oauth(state: &AppState, hash: &str, resource: &str) -> AppResult<Subject> {
    let row:Option<(i32,String,String,String,String)>=sqlx::query_as("SELECT u.id,u.username,u.role,g.client_id,t.scope FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id JOIN users u ON u.id=g.user_id WHERE t.token_hash=$1 AND g.resource=$2 AND NOT g.revoked AND t.expires_at>NOW() AND g.expires_at>NOW() AND u.is_active")
        .bind(hash).bind(resource).fetch_optional(&state.pool).await?;
    let Some((uid, name, role, client, scope)) = row else {
        return Err(denied());
    };
    let r = oauth::resolve_resource(state, resource).await?;
    oauth::validate_scopes(&r, &scope, &role)?;
    Ok(Subject {
        key: None,
        oauth_hash: Some(hash.into()),
        uid: Some(uid),
        name,
        client,
        role,
        scopes: scope.split_whitespace().map(str::to_owned).collect(),
    })
}
pub fn builtin_scope(tool: &str, target: &str, resource: &Resource) -> Option<&'static str> {
    if target.is_empty() && resource.scopes.iter().any(|scope| scope == "skill:read") {
        return match tool {
            "list_skill_folders" | "search_skills" | "load_skill" | "export_skill" => Some("skill:read"),
            "upload_skill" if resource.scopes.iter().any(|scope| scope == "skill:write") => Some("skill:write"),
            _ => None,
        };
    }
    if target == "photo" {
        return match tool {
            "list_photo_diaries" => Some("photo:read"),
            "create_photo_upload"
            | "register_photo_diary"
            | "update_photo_diary"
            | "delete_photo_diary" => Some("photo:write"),
            _ => None,
        };
    }
    if resource.scopes.iter().any(|s| s == "memory:read") {
        return match tool {
            "search_user_memory"
            | "search_project_knowledge"
            | "load_design_philosophy"
            | "search_architecture_decision"
            | "list_memories" => Some("memory:read"),
            "remember_user_fact"
            | "store_project_knowledge"
            | "remember_design_philosophy"
            | "record_architecture_decision"
            | "remember_episodic"
            | "delete_memories"
            | "feedback_memory" => Some("memory:write"),
            _ => None,
        };
    }
    if !resource.scopes.iter().any(|s| s == "blog:read") {
        return None;
    }
    match tool {
        "list_documents" | "search_documents" | "read_document" | "list_document_versions" => {
            Some("blog:read")
        }
        "create_document" | "update_document" | "delete_document" | "restore_document"
        | "rollback_document" => Some("blog:write"),
        _ => None,
    }
}
const BUILTIN_TOOLS: &[&str] = &[
    "search_skills",
    "list_skill_folders",
    "upload_skill",
    "export_skill",
    "load_skill",
    "list_documents",
    "search_documents",
    "read_document",
    "list_document_versions",
    "create_document",
    "update_document",
    "delete_document",
    "restore_document",
    "rollback_document",
    "list_photo_diaries",
    "create_photo_upload",
    "register_photo_diary",
    "update_photo_diary",
    "delete_photo_diary",
    "search_user_memory",
    "search_project_knowledge",
    "load_design_philosophy",
    "search_architecture_decision",
    "list_memories",
    "remember_user_fact",
    "store_project_knowledge",
    "remember_design_philosophy",
    "record_architecture_decision",
    "remember_episodic",
    "delete_memories",
    "feedback_memory",
];
pub async fn service_id(state: &AppState, resource: &str, target: &str) -> AppResult<Option<i64>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM mcp_services WHERE resource=$1 AND target=$2 ORDER BY id LIMIT 1",
    )
    .bind(resource)
    .bind(target)
    .fetch_optional(&state.pool)
    .await?)
}
pub async fn tool_scopes(
    state: &AppState,
    sid: Option<i64>,
    name: &str,
    target: &str,
    r: &Resource,
) -> AppResult<Vec<String>> {
    if let Some(sid) = sid {
        let row: Option<(Vec<String>, bool)> = sqlx::query_as(
            "SELECT required_scopes,enabled FROM mcp_tools WHERE service_id=$1 AND name=$2",
        )
        .bind(sid)
        .bind(name)
        .fetch_optional(&state.pool)
        .await?;
        if let Some((scopes, enabled)) = row {
            if !enabled {
                return Err(forbidden());
            }
            if !scopes.is_empty() {
                return Ok(scopes);
            }
        }
    }
    builtin_scope(name, target, r)
        .filter(|scope| r.scopes.iter().any(|s| s == scope))
        .map(|s| vec![s.into()])
        .ok_or_else(forbidden)
}

#[derive(Clone, FromRow)]
pub struct Delegation {
    pub purpose: String,
    pub service_id: Option<i64>,
    pub profile_id: Option<i64>,
    pub source_key_id: Option<i64>,
    pub source_key_revision: Option<i64>,
    pub source_oauth_hash: Option<String>,
    pub resource: String,
    pub target: String,
    pub tool_name: String,
    pub scopes: Vec<String>,
    pub expires_at: DateTime<Utc>,
}
pub async fn mint(
    state: &AppState,
    source: &Subject,
    sid: Option<i64>,
    pid: Option<i64>,
    resource: &str,
    target: &str,
    tool: &str,
    scopes: &[String],
    purpose: &str,
) -> AppResult<String> {
    let token = format!("mcpd_{}", oauth::secret());
    sqlx::query("INSERT INTO mcp_delegations(token_hash,purpose,service_id,profile_id,source_key_id,source_key_revision,source_oauth_hash,resource,target,subject_user_id,subject_name,client_id,tool_name,scopes,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NOW()+INTERVAL '60 seconds')")
        .bind(oauth::hash(&token)).bind(purpose).bind(sid).bind(pid).bind(source.key.as_ref().map(|k|k.id)).bind(source.key.as_ref().map(|k|k.revision)).bind(&source.oauth_hash)
        .bind(resource).bind(target).bind(source.uid).bind(&source.name).bind(&source.client).bind(tool).bind(scopes).execute(&state.pool).await?;
    Ok(token)
}
pub async fn delegation(state: &AppState, token: &str) -> AppResult<(Delegation, Subject)> {
    let d = sqlx::query_as::<_, Delegation>(
        "SELECT * FROM mcp_delegations WHERE token_hash=$1 AND expires_at>NOW()",
    )
    .bind(oauth::hash(token))
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(denied)?;
    let source_resource = if let Some(pid) = d.profile_id {
        crate::modules::mcp::governance::profile_resource(state, pid).await?
    } else {
        d.resource.clone()
    };
    let subject = if let Some(id) = d.source_key_id {
        let key = key_by_id(state, id).await?;
        if Some(key.revision) != d.source_key_revision {
            return Err(denied());
        }
        Subject {
            uid: key.subject_user_id,
            name: key.subject_name.clone(),
            client: format!("api-key:{}", key.id),
            role: key.role.clone(),
            key: Some(key),
            oauth_hash: None,
            scopes: vec![],
        }
    } else if let Some(hash) = &d.source_oauth_hash {
        subject_oauth(state, hash, &source_resource).await?
    } else {
        return Err(denied());
    };
    if let Some(sid) = d.service_id {
        if d.profile_id.is_some() {
            let allowed:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM mcp_profiles p JOIN mcp_profile_tools pt ON pt.profile_id=p.id JOIN mcp_tools t ON t.id=pt.tool_id JOIN mcp_services s ON s.id=t.service_id WHERE p.id=$1 AND p.enabled AND s.enabled AND t.enabled AND s.sync_status='ok' AND t.service_id=$2 AND t.name=$3)")
                .bind(d.profile_id).bind(sid).bind(&d.tool_name).fetch_one(&state.pool).await?;
            if !allowed && d.purpose != "catalog" {
                return Err(forbidden());
            }
        }
    }
    for scope in &d.scopes {
        if !(subject.allows(&d.resource, &d.target, scope)
            || d.profile_id.is_some() && subject.allows(&source_resource, "", scope))
        {
            return Err(forbidden());
        }
    }
    Ok((d, subject))
}
pub async fn key_by_id(state: &AppState, id: i64) -> AppResult<KeyIdentity> {
    let row:Option<KeyIdentity>=sqlx::query_as("SELECT k.id,k.client_name,k.kind,k.policy_mode,k.grants,CASE WHEN k.kind='root' THEN NULL ELSE COALESCE(k.subject_user_id,k.created_by::integer) END AS subject_user_id,k.revision,CASE WHEN k.kind='root' THEN 'service' ELSE COALESCE(u.role,'service') END AS role,CASE WHEN k.kind='root' THEN k.client_name ELSE COALESCE(u.username,k.client_name) END AS subject_name FROM api_keys k LEFT JOIN users u ON u.id::bigint=COALESCE(k.subject_user_id::bigint,k.created_by) WHERE k.id=$1 AND NOT k.is_revoked AND (k.expires_at IS NULL OR k.expires_at>NOW()) AND (k.kind='root' OR COALESCE(k.subject_user_id::bigint,k.created_by) IS NULL OR u.is_active)")
        .bind(id).fetch_optional(&state.pool).await?;
    row.ok_or_else(denied)
}
#[derive(Deserialize)]
pub struct AuthorizeRequest {
    pub credential: Credential,
    pub resource: String,
    #[serde(default)]
    pub target: String,
    pub method: String,
    #[serde(default)]
    pub tool: String,
}
pub async fn authorize(state: &AppState, req: AuthorizeRequest) -> AppResult<Value> {
    let target = req.target.trim().to_ascii_lowercase();
    let sid = service_id(state, &req.resource, &target).await?;
    let (source, limited) = if req.credential.kind == "delegation" {
        let (d, s) = delegation(state, &req.credential.value).await?;
        if d.resource != req.resource
            || d.target != target
            || !matches!(d.purpose.as_str(), "catalog" | "execution")
            || (req.method == "tools/call" && (d.purpose != "execution" || d.tool_name != req.tool))
        {
            return Err(forbidden());
        }
        (s, Some(d))
    } else {
        (
            subject(state, &req.credential, &req.resource, &target).await?,
            None,
        )
    };
    let resource=match oauth::resolve_resource(state,&req.resource).await {
        Ok(resource)=>resource,
        Err(AppError::BadRequest(_)) if limited.as_ref().is_some_and(|d|d.purpose=="catalog")&&source.key.as_ref().is_some_and(|k|k.kind=="root")=>Resource{name:"catalog bootstrap".into(),resource:req.resource.clone(),scopes:vec![]},
        Err(error)=>return Err(error),
    };
    let mut allowed = Vec::new();
    for tool in BUILTIN_TOOLS {
        if let Some(scope) = builtin_scope(tool, &target, &resource) {
            if source.allows(&req.resource, &target, scope)
                && tool_scopes(state, sid, tool, &target, &resource)
                    .await
                    .is_ok_and(|scopes| {
                        scopes
                            .iter()
                            .all(|s| source.allows(&req.resource, &target, s))
                    })
            {
                allowed.push((*tool).to_owned());
            }
        }
    }
    if let Some(sid) = sid {
        let rows: Vec<(String, Vec<String>)> = sqlx::query_as(
            "SELECT name,required_scopes FROM mcp_tools WHERE service_id=$1 AND enabled",
        )
        .bind(sid)
        .fetch_all(&state.pool)
        .await?;
        for (name, scopes) in rows {
            if !scopes.is_empty()
                && scopes
                    .iter()
                    .all(|s| source.allows(&req.resource, &target, s))
            {
                allowed.push(name);
            }
        }
    }
    let mut backend = None;
    if req.method == "tools/call" {
        let required = tool_scopes(state, sid, &req.tool, &target, &resource).await?;
        let scope_resource = if let Some(d) = &limited {
            if let Some(pid) = d.profile_id {
                crate::modules::mcp::governance::profile_resource(state, pid).await?
            } else {
                req.resource.clone()
            }
        } else {
            req.resource.clone()
        };
        if !required.iter().all(|s| {
            (source.allows(&req.resource, &target, s)
                || limited.as_ref().is_some_and(|d| d.profile_id.is_some())
                    && source.allows(&scope_resource, "", s))
                && limited.as_ref().is_none_or(|d| d.scopes.contains(s))
        }) {
            return Err(forbidden());
        }
        backend = Some(
            mint(
                state,
                &source,
                sid,
                limited.as_ref().and_then(|d| d.profile_id),
                &req.resource,
                &target,
                &req.tool,
                &required,
                "backend",
            )
            .await?,
        );
    } else if !matches!(
        req.method.as_str(),
        "initialize"
            | "notifications/initialized"
            | "server/discover"
            | "tools/list"
            | "ping"
            | "transport"
    ) {
        return Err(forbidden());
    }
    if let Some(d) = &limited {
        if d.purpose == "execution" {
            allowed = vec![d.tool_name.clone()];
        }
    }
    allowed.sort();
    allowed.dedup();
    Ok(
        json!({"active":true,"sub":source.name,"user_id":source.uid,"client_id":source.client,"role":source.role,"allowed_tools":if limited.as_ref().is_some_and(|d|d.purpose=="catalog"){Value::Null}else{json!(allowed)},"backend_token":backend}),
    )
}

#[derive(Deserialize)]
pub struct BackendRequest {
    pub token: String,
    pub backend: String,
    pub method: String,
    pub path: String,
}
pub async fn backend_verify(state: &AppState, r: BackendRequest) -> AppResult<Value> {
    let (d, s) = delegation(state, &r.token).await?;
    // A scope name on another resource must never become authority over this backend.
    let trusted = state.config.oauth_resources.iter().any(|resource| {
        resource.resource == d.resource
            && resource
                .scopes
                .iter()
                .any(|scope| match r.backend.as_str() {
                    "view" => scope.starts_with("blog:") || scope.starts_with("photo:"),
                    "memory" => scope.starts_with("memory:"),
                    "skill" => resource.resource == "https://skill.ranxin.cc/mcp"
                        && scope == "skill:read",
                    _ => false,
                })
    });
    if !trusted {
        return Err(forbidden());
    }

    if d.purpose != "backend" || !backend_path(&d.tool_name, &r.backend, &r.method, &r.path) {
        return Err(forbidden());
    }
    let resource = oauth::resolve_resource(state, &d.resource).await?;
    let required = tool_scopes(state, d.service_id, &d.tool_name, &d.target, &resource).await?;
    if !required.iter().all(|scope| d.scopes.contains(scope)) {
        return Err(forbidden());
    }
    Ok(
        json!({"active":true,"sub":s.name,"user_id":s.uid,"client_id":s.client,"actor":"mcp-service","role":s.role,"tool":d.tool_name,"resource":d.resource,"expires_at":d.expires_at}),
    )
}
pub fn backend_path(tool: &str, backend: &str, method: &str, path: &str) -> bool {
    let raw=path.split('?').next().unwrap_or("");
    let lower=raw.to_ascii_lowercase();
    if raw.len()>8192 || ["%2f","%5c","%25","%00"].iter().any(|v|lower.contains(v)){return false;}
    let Ok(decoded)=percent_encoding::percent_decode_str(raw).decode_utf8() else{return false;};
    let path=decoded.as_ref();
    if path.contains("..")||path.contains("//")||path.contains(['%','\\','?','#'])||path.chars().any(char::is_control){return false;}
    let p:Vec<_>=path.trim_matches('/').split('/').collect();
    let valid_doc=|value:&str|{let Some(slug)=value.strip_prefix("/api/docs/")else{return false;};let parts:Vec<_>=slug.split('/').collect();!slug.is_empty()&&parts.iter().all(|s|!s.is_empty())&&slug!="recycle-bin"&&!matches!(parts.last(),Some(&"raw"|&"deleted"|&"purge"|&"restore"|&"rollback"|&"versions"))&&!(parts.len()>1&&parts[parts.len()-2]=="versions")};
    let doc=valid_doc(path);
    if backend == "view" {
        return match tool {
            "list_documents" | "search_documents" => method == "GET" && path == "/api/docs",
            "read_document" => method == "GET" && doc,
            "create_document" => method == "POST" && path == "/api/docs",
            "update_document" => method == "PUT" && doc,
            "delete_document" => method == "DELETE" && doc,
            "restore_document"=>method=="PUT"&&path.strip_suffix("/restore").is_some_and(valid_doc),
            "rollback_document"=>method=="POST"&&path.strip_suffix("/rollback").is_some_and(valid_doc),
            "list_document_versions"=>method=="GET"&&path.strip_suffix("/versions").is_some_and(valid_doc),
            "create_photo_upload" => method == "POST" && path == "/api/photos/upload-url",
            "register_photo_diary" => method == "POST" && path == "/api/photos",
            "list_photo_diaries" => method == "GET" && path == "/api/photos",
            "update_photo_diary" => {
                method == "PUT" && p.len() == 3 && p[0] == "api" && p[1] == "photos"
            }
            "delete_photo_diary" => {
                method == "DELETE" && p.len() == 3 && p[0] == "api" && p[1] == "photos"
            }
            _ => false,
        };
    }
    if backend == "skill" {
        return match (tool, method, p.as_slice()) {
            ("upload_skill", "PUT", ["api", "skill-transfers", "drafts", _, filename]) => filename.ends_with(".skill"),
            ("export_skill", "GET", ["api", "skill-transfers", "releases", _, _]) => true,
            _ => false,
        };
    }
    if backend != "memory" {
        return false;
    }
    match tool {
        "remember_user_fact" => method == "POST" && path == "/api/memories",
        "search_user_memory" | "search_architecture_decision" | "load_design_philosophy" => {
            method == "GET"
                && (path == "/api/memories/search"
                    || path == "/api/memories"
                    || p.len() == 4 && p[0] == "api" && p[1] == "projects" && p[3] == "documents")
        }
        "list_memories" => {
            method == "GET"
                && (path == "/api/memories"
                    || p.len() == 4 && p[0] == "api" && p[1] == "projects" && p[3] == "documents")
        }
        "store_project_knowledge" => {
            method == "POST"
                && p.len() == 4
                && p[0] == "api"
                && p[1] == "projects"
                && p[3] == "documents"
        }
        "search_project_knowledge" => {
            method == "POST"
                && p.len() == 4
                && p[0] == "api"
                && p[1] == "projects"
                && p[3] == "search"
        }
        "remember_design_philosophy" => method == "POST" && path == "/api/memories/philosophy",
        "record_architecture_decision" => method == "POST" && path == "/api/memories/decision",
        "remember_episodic" => method == "POST" && path == "/api/memories/episodic",
        "delete_memories" => {
            (method == "DELETE"
                && (p.len() == 3 && p[0] == "api" && p[1] == "memories"
                    || p.len() == 5 && p[0] == "api" && p[1] == "projects" && p[3] == "documents"))
                || (method == "GET"
                    && (path == "/api/memories"
                        || p.len() == 4
                            && p[0] == "api"
                            && p[1] == "projects"
                            && p[3] == "documents"))
        }
        "feedback_memory" => {
            method == "POST"
                && p.len() == 4
                && p[0] == "api"
                && p[1] == "memories"
                && p[3] == "feedback"
        }
        _ => false,
    }
}
