use std::collections::HashMap;

use chrono::{DateTime, Utc};
use sqlx::PgPool;
use uuid::Uuid;

use crate::config::Config;
use crate::error::AppError;

use super::model::*;
use super::token;
use super::format;

const MAX_TEXT_BYTES: usize = 512 * 1024;
const VERSION_KEEP: i64 = 50;

fn unique_violation(err: &sqlx::Error) -> bool {
    match err {
        sqlx::Error::Database(db) => db.code().map(|c| c.as_ref() == "23505").unwrap_or(false),
        _ => false,
    }
}

fn validate_kind(kind: &str) -> Result<(), AppError> {
    if matches!(kind, "ruleset" | "dns" | "groups" | "raw") {
        Ok(())
    } else {
        Err(AppError::BadRequest(format!(
            "不支持的片段类型：{}（可选 ruleset/dns/groups/raw）",
            kind
        )))
    }
}

fn check_size(text: &str) -> Result<(), AppError> {
    if text.len() > MAX_TEXT_BYTES {
        Err(AppError::PayloadTooLarge(format!(
            "单个文本上限 {} KB",
            MAX_TEXT_BYTES / 1024
        )))
    } else {
        Ok(())
    }
}

fn check_sensitive(text: &str, allow_sensitive: bool) -> Result<(), AppError> {
    if allow_sensitive {
        return Ok(());
    }
    let findings = format::sensitive_findings(text);
    if findings.is_empty() {
        Ok(())
    } else {
        Err(AppError::BadRequest(format!(
            "疑似包含敏感信息（订阅链接/密码/uuid），如确认继续请设置 allow_sensitive=true：{}",
            findings.join("；")
        )))
    }
}

// ============================================================
// Snippet
// ============================================================

pub async fn list_snippets(
    pool: &PgPool,
    kind: Option<&str>,
) -> Result<Vec<Snippet>, AppError> {
    match kind {
        Some(kind) => {
            if !matches!(kind, "ruleset" | "dns" | "groups" | "raw") {
                return Err(AppError::BadRequest("未知片段类型".into()));
            }
            Ok(sqlx::query_as::<_, Snippet>(
                "SELECT * FROM cfg_snippet WHERE kind=$1 ORDER BY updated_at DESC",
            )
            .bind(kind)
            .fetch_all(pool)
            .await?)
        }
        None => Ok(
            sqlx::query_as::<_, Snippet>("SELECT * FROM cfg_snippet ORDER BY updated_at DESC")
                .fetch_all(pool)
                .await?,
        ),
    }
}

pub async fn get_snippet(pool: &PgPool, id: i64) -> Result<Snippet, AppError> {
    sqlx::query_as::<_, Snippet>("SELECT * FROM cfg_snippet WHERE id=$1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("片段不存在".into()))
}

pub async fn create_snippet(
    pool: &PgPool,
    req: CreateSnippetReq,
) -> Result<Snippet, AppError> {
    validate_kind(&req.kind)?;
    check_size(&req.content)?;
    check_sensitive(&req.content, req.allow_sensitive)?;
    if req.name.trim().is_empty() {
        return Err(AppError::BadRequest("片段名称不能为空".into()));
    }

    let snippet = sqlx::query_as::<_, Snippet>(
        "INSERT INTO cfg_snippet (kind, name, description, content, tags)
         VALUES ($1, $2, $3, $4, $5) RETURNING *",
    )
    .bind(&req.kind)
    .bind(req.name.trim())
    .bind(&req.description)
    .bind(&req.content)
    .bind(&req.tags)
    .fetch_one(pool)
    .await
    .map_err(|err| {
        if unique_violation(&err) {
            AppError::BadRequest(format!("片段名称已存在：{}", req.name.trim()))
        } else {
            AppError::Database(err)
        }
    })?;

    insert_snippet_version(pool, snippet.id, &snippet.content, "创建").await?;
    Ok(snippet)
}

pub async fn update_snippet(
    pool: &PgPool,
    id: i64,
    req: UpdateSnippetReq,
) -> Result<Snippet, AppError> {
    let current = get_snippet(pool, id).await?;
    if let Some(kind) = &req.kind {
        validate_kind(kind)?;
    }
    if let Some(content) = &req.content {
        check_size(content)?;
        check_sensitive(content, req.allow_sensitive)?;
    }
    if let Some(name) = &req.name {
        if name.trim().is_empty() {
            return Err(AppError::BadRequest("片段名称不能为空".into()));
        }
    }

    let updated = sqlx::query_as::<_, Snippet>(
        "UPDATE cfg_snippet SET
            kind = COALESCE($2, kind),
            name = COALESCE($3, name),
            description = COALESCE($4, description),
            content = COALESCE($5, content),
            tags = COALESCE($6, tags),
            updated_at = NOW()
         WHERE id=$1 RETURNING *",
    )
    .bind(id)
    .bind(req.kind.as_deref())
    .bind(req.name.as_deref().map(str::trim))
    .bind(req.description.as_deref())
    .bind(req.content.as_deref())
    .bind(req.tags.as_deref())
    .fetch_one(pool)
    .await
    .map_err(|err| {
        if unique_violation(&err) {
            AppError::BadRequest("片段名称已存在".into())
        } else {
            AppError::Database(err)
        }
    })?;

    insert_snippet_version(pool, id, &updated.content, &req.note).await?;
    trim_snippet_versions(pool, id).await?;
    let _ = current;
    Ok(updated)
}

pub async fn delete_snippet(pool: &PgPool, id: i64) -> Result<(), AppError> {
    let snippet = get_snippet(pool, id).await?;
    let referrers = profile_referrers(pool, &snippet.name).await?;
    if !referrers.is_empty() {
        return Err(AppError::BadRequest(format!(
            "片段仍被以下配置引用：{}",
            referrers.join("、")
        )));
    }
    let rows = sqlx::query("DELETE FROM cfg_snippet WHERE id=$1")
        .bind(id)
        .execute(pool)
        .await?
        .rows_affected();
    if rows == 0 {
        return Err(AppError::NotFound("片段不存在".into()));
    }
    Ok(())
}

async fn profile_referrers(pool: &PgPool, name: &str) -> Result<Vec<String>, AppError> {
    let profiles = sqlx::query_as::<_, Profile>(
        "SELECT id, name, format, layout, variables, created_at, updated_at FROM cfg_profile",
    )
    .fetch_all(pool)
    .await?;
    let mut names = Vec::new();
    for profile in profiles {
        if layout_references(&profile.layout, name) {
            names.push(profile.name);
        }
    }
    Ok(names)
}

fn layout_references(layout: &serde_json::Value, name: &str) -> bool {
    let Ok(layout) = serde_json::from_value::<Layout>(layout.clone()) else {
        return false;
    };
    layout
        .header
        .as_ref()
        .map(|r| r.snippet == name)
        .unwrap_or(false)
        || layout
            .dns
            .as_ref()
            .map(|r| r.snippet == name)
            .unwrap_or(false)
        || layout.groups.iter().any(|r| r.snippet == name)
        || layout.providers.iter().any(|p| p == name)
        || layout.rules.iter().any(|rule| match rule {
            RuleItem::Ruleset { ruleset, .. } => ruleset == name,
            RuleItem::Line { .. } => false,
        })
}

async fn insert_snippet_version(
    pool: &PgPool,
    snippet_id: i64,
    content: &str,
    note: &str,
) -> Result<(), AppError> {
    sqlx::query(
        "INSERT INTO cfg_snippet_version (snippet_id, content, note) VALUES ($1, $2, $3)",
    )
    .bind(snippet_id)
    .bind(content)
    .bind(note)
    .execute(pool)
    .await?;
    Ok(())
}

async fn trim_snippet_versions(pool: &PgPool, snippet_id: i64) -> Result<(), AppError> {
    sqlx::query(
        "DELETE FROM cfg_snippet_version
         WHERE snippet_id=$1 AND id NOT IN (
             SELECT id FROM cfg_snippet_version
             WHERE snippet_id=$1 ORDER BY created_at DESC, id DESC LIMIT $2
         )",
    )
    .bind(snippet_id)
    .bind(VERSION_KEEP)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn list_snippet_versions(
    pool: &PgPool,
    snippet_id: i64,
) -> Result<Vec<SnippetVersion>, AppError> {
    get_snippet(pool, snippet_id).await?;
    Ok(sqlx::query_as::<_, SnippetVersion>(
        "SELECT * FROM cfg_snippet_version WHERE snippet_id=$1 ORDER BY created_at DESC, id DESC",
    )
    .bind(snippet_id)
    .fetch_all(pool)
    .await?)
}

pub async fn rollback_snippet(
    pool: &PgPool,
    snippet_id: i64,
    version_id: i64,
    note: &str,
) -> Result<Snippet, AppError> {
    let version = sqlx::query_as::<_, SnippetVersion>(
        "SELECT * FROM cfg_snippet_version WHERE id=$1 AND snippet_id=$2",
    )
    .bind(version_id)
    .bind(snippet_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("片段版本不存在".into()))?;

    let updated = sqlx::query_as::<_, Snippet>(
        "UPDATE cfg_snippet SET content=$2, updated_at=NOW() WHERE id=$1 RETURNING *",
    )
    .bind(snippet_id)
    .bind(&version.content)
    .fetch_one(pool)
    .await?;

    insert_snippet_version(pool, snippet_id, &updated.content, note).await?;
    trim_snippet_versions(pool, snippet_id).await?;
    Ok(updated)
}

// ============================================================
// Profile
// ============================================================

pub async fn list_profiles(pool: &PgPool) -> Result<Vec<Profile>, AppError> {
    Ok(
        sqlx::query_as::<_, Profile>(
            "SELECT id, name, format, layout, variables, created_at, updated_at
             FROM cfg_profile ORDER BY updated_at DESC",
        )
        .fetch_all(pool)
        .await?,
    )
}

pub async fn get_profile(pool: &PgPool, id: i64) -> Result<Profile, AppError> {
    sqlx::query_as::<_, Profile>(
        "SELECT id, name, format, layout, variables, created_at, updated_at
         FROM cfg_profile WHERE id=$1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("配置不存在".into()))
}

pub async fn create_profile(
    pool: &PgPool,
    config: &Config,
    req: CreateProfileReq,
) -> Result<Profile, AppError> {
    if req.name.trim().is_empty() {
        return Err(AppError::BadRequest("配置名称不能为空".into()));
    }
    if req.format != "clash" {
        return Err(AppError::BadRequest(format!("不支持的格式：{}", req.format)));
    }
    let _: Layout = serde_json::from_value(req.layout.clone())
        .map_err(|e| AppError::BadRequest(format!("layout 结构不合法：{}", e)))?;
    if !req.variables.is_null() && !req.variables.is_object() {
        return Err(AppError::BadRequest("variables 必须是对象".into()));
    }

    let profile = sqlx::query_as::<_, Profile>(
        "INSERT INTO cfg_profile (name, format, layout, variables)
         VALUES ($1, $2, $3, $4) RETURNING *",
    )
    .bind(req.name.trim())
    .bind(&req.format)
    .bind(&req.layout)
    .bind(if req.variables.is_null() {
        serde_json::json!({})
    } else {
        req.variables
    })
    .fetch_one(pool)
    .await
    .map_err(|err| {
        if unique_violation(&err) {
            AppError::BadRequest(format!("配置名称已存在：{}", req.name.trim()))
        } else {
            AppError::Database(err)
        }
    })?;

    save_profile_version(pool, config, &profile, "创建").await?;
    Ok(profile)
}

pub async fn update_profile(
    pool: &PgPool,
    config: &Config,
    id: i64,
    req: UpdateProfileReq,
) -> Result<Profile, AppError> {
    get_profile(pool, id).await?;
    if let Some(layout) = &req.layout {
        let _: Layout = serde_json::from_value(layout.clone())
            .map_err(|e| AppError::BadRequest(format!("layout 结构不合法：{}", e)))?;
    }
    if let Some(format) = &req.format {
        if format != "clash" {
            return Err(AppError::BadRequest(format!("不支持的格式：{}", format)));
        }
    }
    if let Some(variables) = &req.variables {
        if !variables.is_object() {
            return Err(AppError::BadRequest("variables 必须是对象".into()));
        }
    }

    let profile = sqlx::query_as::<_, Profile>(
        "UPDATE cfg_profile SET
            name = COALESCE($2, name),
            format = COALESCE($3, format),
            layout = COALESCE($4, layout),
            variables = COALESCE($5, variables),
            updated_at = NOW()
         WHERE id=$1 RETURNING *",
    )
    .bind(id)
    .bind(req.name.as_deref().map(str::trim))
    .bind(req.format.as_deref())
    .bind(req.layout.as_ref())
    .bind(req.variables.as_ref())
    .fetch_one(pool)
    .await
    .map_err(|err| {
        if unique_violation(&err) {
            AppError::BadRequest("配置名称已存在".into())
        } else {
            AppError::Database(err)
        }
    })?;

    save_profile_version(pool, config, &profile, &req.note).await?;
    Ok(profile)
}

pub async fn delete_profile(pool: &PgPool, id: i64) -> Result<(), AppError> {
    let rows = sqlx::query("DELETE FROM cfg_profile WHERE id=$1")
        .bind(id)
        .execute(pool)
        .await?
        .rows_affected();
    if rows == 0 {
        return Err(AppError::NotFound("配置不存在".into()));
    }
    Ok(())
}

async fn save_profile_version(
    pool: &PgPool,
    config: &Config,
    profile: &Profile,
    note: &str,
) -> Result<ProfileVersion, AppError> {
    let rendered = match render_profile(pool, config, profile, None, None).await {
        Ok(text) => text,
        Err(err) => format!("# 渲染失败：{}\n", err),
    };
    let version = sqlx::query_as::<_, ProfileVersion>(
        "INSERT INTO cfg_profile_version (profile_id, layout, rendered, note, published)
         VALUES ($1, $2, $3, $4, FALSE) RETURNING *",
    )
    .bind(profile.id)
    .bind(&profile.layout)
    .bind(&rendered)
    .bind(note)
    .fetch_one(pool)
    .await?;
    trim_profile_versions(pool, profile.id).await?;
    Ok(version)
}

async fn trim_profile_versions(pool: &PgPool, profile_id: i64) -> Result<(), AppError> {
    sqlx::query(
        "DELETE FROM cfg_profile_version
         WHERE profile_id=$1 AND published=FALSE AND id NOT IN (
             SELECT id FROM cfg_profile_version
             WHERE profile_id=$1 AND published=FALSE
             ORDER BY created_at DESC, id DESC LIMIT $2
         )",
    )
    .bind(profile_id)
    .bind(VERSION_KEEP)
    .execute(pool)
    .await?;
    Ok(())
}

/// 加载全部片段（渲染与引用检查使用）
pub async fn load_snippets(pool: &PgPool) -> Result<HashMap<String, Snippet>, AppError> {
    let snippets =
        sqlx::query_as::<_, Snippet>("SELECT * FROM cfg_snippet ORDER BY id").fetch_all(pool).await?;
    Ok(snippets.into_iter().map(|s| (s.name.clone(), s)).collect())
}

fn variables_map(value: &serde_json::Value) -> Result<HashMap<String, String>, AppError> {
    let Some(object) = value.as_object() else {
        return Err(AppError::BadRequest("variables 必须是对象".into()));
    };
    let mut map = HashMap::new();
    for (key, value) in object {
        let Some(text) = value.as_str() else {
            return Err(AppError::BadRequest(format!(
                "变量 {} 必须是字符串",
                key
            )));
        };
        map.insert(key.clone(), text.to_string());
    }
    Ok(map)
}

/// 渲染配置。`layout_override` / `variables_override` 用于未保存草稿预览。
pub async fn render_profile(
    pool: &PgPool,
    config: &Config,
    profile: &Profile,
    layout_override: Option<serde_json::Value>,
    variables_override: Option<serde_json::Value>,
) -> Result<String, String> {
    let layout_value = layout_override.unwrap_or_else(|| profile.layout.clone());
    let layout: Layout = serde_json::from_value(layout_value)
        .map_err(|e| format!("layout 结构不合法：{}", e))?;
    let variables_value = variables_override.unwrap_or_else(|| profile.variables.clone());
    let variables = variables_map(&variables_value).map_err(|e| format!("{:?}", e))?;
    let snippets = load_snippets(pool)
        .await
        .map_err(|e| format!("加载片段失败：{:?}", e))?;

    let secret = token::derive_secret(config);
    let mut provider_urls = HashMap::new();
    for name in &layout.providers {
        let snippet = snippets
            .get(name)
            .ok_or_else(|| format!("provider 引用了不存在的规则集片段：{}", name))?;
        if snippet.kind != "ruleset" {
            return Err(format!("provider {} 的片段类型不是 ruleset", name));
        }
        let token_text = ensure_scope_token(pool, &secret, "snippet", snippet.id)
            .await
            .map_err(|e| format!("生成规则集 token 失败：{:?}", e))?;
        provider_urls.insert(
            name.clone(),
            format!("{}/cfg/r/{}.yaml", config.cfg_base_url, token_text),
        );
    }

    format::render(&profile.format, &layout, &snippets, &variables, &provider_urls)
}

pub async fn validate_profile(
    pool: &PgPool,
    config: &Config,
    profile: &Profile,
    layout_override: Option<serde_json::Value>,
    variables_override: Option<serde_json::Value>,
) -> Result<(String, Vec<Issue>), AppError> {
    let rendered = render_profile(pool, config, profile, layout_override, variables_override)
        .await
        .map_err(AppError::BadRequest)?;
    let issues = format::validate(&profile.format, &rendered, None);
    Ok((rendered, issues))
}

pub async fn publish_profile(
    pool: &PgPool,
    config: &Config,
    id: i64,
) -> Result<(Option<ProfileVersion>, Vec<Issue>), AppError> {
    let profile = get_profile(pool, id).await?;
    let (rendered, issues) =
        validate_profile(pool, config, &profile, None, None).await?;
    if issues.iter().any(|i| i.severity == Severity::Error) {
        return Ok((None, issues));
    }

    let version = sqlx::query_as::<_, ProfileVersion>(
        "INSERT INTO cfg_profile_version (profile_id, layout, rendered, note, published)
         VALUES ($1, $2, $3, '发布', TRUE) RETURNING *",
    )
    .bind(profile.id)
    .bind(&profile.layout)
    .bind(&rendered)
    .fetch_one(pool)
    .await?;
    Ok((Some(version), issues))
}

pub async fn list_profile_versions(
    pool: &PgPool,
    profile_id: i64,
) -> Result<Vec<ProfileVersion>, AppError> {
    get_profile(pool, profile_id).await?;
    Ok(sqlx::query_as::<_, ProfileVersion>(
        "SELECT * FROM cfg_profile_version WHERE profile_id=$1
         ORDER BY created_at DESC, id DESC",
    )
    .bind(profile_id)
    .fetch_all(pool)
    .await?)
}

pub async fn get_profile_version(
    pool: &PgPool,
    profile_id: i64,
    version_id: i64,
) -> Result<ProfileVersion, AppError> {
    sqlx::query_as::<_, ProfileVersion>(
        "SELECT * FROM cfg_profile_version WHERE id=$1 AND profile_id=$2",
    )
    .bind(version_id)
    .bind(profile_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("配置版本不存在".into()))
}

pub async fn rollback_profile(
    pool: &PgPool,
    config: &Config,
    profile_id: i64,
    version_id: i64,
) -> Result<ProfileVersion, AppError> {
    let target = get_profile_version(pool, profile_id, version_id).await?;
    let profile = sqlx::query_as::<_, Profile>(
        "UPDATE cfg_profile SET layout=$2, updated_at=NOW() WHERE id=$1 RETURNING *",
    )
    .bind(profile_id)
    .bind(&target.layout)
    .fetch_one(pool)
    .await?;
    let rendered = render_profile(pool, config, &profile, None, None)
        .await
        .map_err(AppError::BadRequest)?;
    let version = sqlx::query_as::<_, ProfileVersion>(
        "INSERT INTO cfg_profile_version (profile_id, layout, rendered, note, published)
         VALUES ($1, $2, $3, '回滚并发布', TRUE) RETURNING *",
    )
    .bind(profile_id)
    .bind(&profile.layout)
    .bind(&rendered)
    .fetch_one(pool)
    .await?;
    Ok(version)
}

// ============================================================
// 占位符与片段接口
// ============================================================

pub fn validate_text(req: &ValidateTextReq) -> Result<Vec<Issue>, AppError> {
    check_size(&req.text)?;
    Ok(format::validate(&req.format, &req.text, req.kind.as_deref()))
}

pub fn import_text(req: &ImportReq) -> Result<ImportResult, AppError> {
    check_size(&req.text)?;
    format::import(&req.format, &req.text).map_err(AppError::BadRequest)
}

// ============================================================
// Token
// ============================================================

pub async fn list_tokens(pool: &PgPool) -> Result<Vec<TokenView>, AppError> {
    let rows = sqlx::query_as::<_, TokenRow>(
        "SELECT * FROM cfg_token ORDER BY created_at DESC, id DESC",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(TokenView::from).collect())
}

pub async fn create_token(
    pool: &PgPool,
    config: &Config,
    req: CreateTokenReq,
) -> Result<CreateTokenResp, AppError> {
    if !matches!(req.scope_type.as_str(), "profile" | "snippet") {
        return Err(AppError::BadRequest("scope_type 必须是 profile 或 snippet".into()));
    }
    match req.scope_type.as_str() {
        "profile" => {
            get_profile(pool, req.scope_id).await?;
        }
        "snippet" => {
            get_snippet(pool, req.scope_id).await?;
        }
        _ => unreachable!(),
    }

    let secret = token::derive_secret(config);
    let (row, plain) = insert_token(
        pool,
        &secret,
        &req.scope_type,
        req.scope_id,
        req.expires_at,
        &req.label,
    )
    .await?;
    Ok(CreateTokenResp {
        token: plain,
        entry: TokenView::from(row),
    })
}

async fn insert_token(
    pool: &PgPool,
    secret: &[u8],
    scope_type: &str,
    scope_id: i64,
    expires_at: Option<DateTime<Utc>>,
    label: &str,
) -> Result<(TokenRow, String), AppError> {
    let nonce = token::new_nonce();
    let temp = token::hash_token(&format!("pending:{}", Uuid::new_v4()));
    let row = sqlx::query_as::<_, TokenRow>(
        "INSERT INTO cfg_token (token_hash, scope_type, scope_id, nonce, label, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *",
    )
    .bind(&temp)
    .bind(scope_type)
    .bind(scope_id)
    .bind(nonce)
    .bind(label)
    .bind(expires_at)
    .fetch_one(pool)
    .await?;

    let plain = token::derive_token(secret, scope_type, scope_id, nonce);
    let hash = token::hash_token(&plain);
    sqlx::query("UPDATE cfg_token SET token_hash=$2 WHERE id=$1")
        .bind(row.id)
        .bind(&hash)
        .execute(pool)
        .await?;

    let mut row = row;
    row.token_hash = hash;
    Ok((row, plain))
}

/// 确保某个 scope 有可用 token，返回明文（确定性派生，无需落库）
pub async fn ensure_scope_token(
    pool: &PgPool,
    secret: &[u8],
    scope_type: &str,
    scope_id: i64,
) -> Result<String, AppError> {
    let existing = sqlx::query_as::<_, TokenRow>(
        "SELECT * FROM cfg_token
         WHERE scope_type=$1 AND scope_id=$2 AND revoked=FALSE
           AND (expires_at IS NULL OR expires_at > NOW())
         ORDER BY id DESC LIMIT 1",
    )
    .bind(scope_type)
    .bind(scope_id)
    .fetch_optional(pool)
    .await?;

    if let Some(row) = existing {
        return Ok(token::derive_token(secret, scope_type, scope_id, row.nonce));
    }
    let (_row, plain) =
        insert_token(pool, secret, scope_type, scope_id, None, "自动创建").await?;
    Ok(plain)
}

pub async fn revoke_token(pool: &PgPool, id: i64) -> Result<TokenView, AppError> {
    let row = sqlx::query_as::<_, TokenRow>(
        "UPDATE cfg_token SET revoked=TRUE WHERE id=$1 RETURNING *",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("token 不存在".into()))?;
    Ok(TokenView::from(row))
}

pub async fn rotate_token(
    pool: &PgPool,
    config: &Config,
    id: i64,
) -> Result<CreateTokenResp, AppError> {
    let old = sqlx::query_as::<_, TokenRow>("SELECT * FROM cfg_token WHERE id=$1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("token 不存在".into()))?;

    sqlx::query("UPDATE cfg_token SET revoked=TRUE WHERE id=$1")
        .bind(id)
        .execute(pool)
        .await?;

    let secret = token::derive_secret(config);
    let (row, plain) = insert_token(
        pool,
        &secret,
        &old.scope_type,
        old.scope_id,
        old.expires_at,
        &old.label,
    )
    .await?;
    Ok(CreateTokenResp {
        token: plain,
        entry: TokenView::from(row),
    })
}

// ============================================================
// 公开输出
// ============================================================

pub async fn find_public_token(
    pool: &PgPool,
    plain: &str,
    expected_scope: &str,
) -> Result<TokenRow, AppError> {
    let hash = token::hash_token(plain);
    let row = sqlx::query_as::<_, TokenRow>("SELECT * FROM cfg_token WHERE token_hash=$1")
        .bind(&hash)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("Not Found".into()))?;

    if row.scope_type != expected_scope || row.revoked {
        return Err(AppError::NotFound("Not Found".into()));
    }
    if let Some(expires_at) = row.expires_at {
        if expires_at <= Utc::now() {
            return Err(AppError::NotFound("Not Found".into()));
        }
    }
    Ok(row)
}

pub async fn touch_token(pool: &PgPool, id: i64) -> Result<(), AppError> {
    sqlx::query(
        "UPDATE cfg_token SET last_used_at=NOW()
         WHERE id=$1 AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL '5 minutes')",
    )
    .bind(id)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn latest_published_rendered(
    pool: &PgPool,
    profile_id: i64,
) -> Result<String, AppError> {
    sqlx::query_scalar::<_, String>(
        "SELECT rendered FROM cfg_profile_version
         WHERE profile_id=$1 AND published=TRUE
         ORDER BY created_at DESC, id DESC LIMIT 1",
    )
    .bind(profile_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("Not Found".into()))
}

pub async fn snippet_content(pool: &PgPool, snippet_id: i64) -> Result<String, AppError> {
    sqlx::query_scalar::<_, String>("SELECT content FROM cfg_snippet WHERE id=$1")
        .bind(snippet_id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound("Not Found".into()))
}

/// 简单统一 diff：共同前缀/后缀定位后输出变更块
pub fn unified_diff(old: &str, new: &str, old_label: &str, new_label: &str) -> String {
    let old_lines: Vec<&str> = old.lines().collect();
    let new_lines: Vec<&str> = new.lines().collect();

    let mut prefix = 0usize;
    while prefix < old_lines.len()
        && prefix < new_lines.len()
        && old_lines[prefix] == new_lines[prefix]
    {
        prefix += 1;
    }
    let mut suffix = 0usize;
    while suffix < old_lines.len().saturating_sub(prefix)
        && suffix < new_lines.len().saturating_sub(prefix)
        && old_lines[old_lines.len() - 1 - suffix] == new_lines[new_lines.len() - 1 - suffix]
    {
        suffix += 1;
    }

    let old_end = old_lines.len() - suffix;
    let new_end = new_lines.len() - suffix;
    if prefix == old_end && prefix == new_end {
        return String::new();
    }

    let mut out = format!("--- {}\n+++ {}\n", old_label, new_label);
    out.push_str(&format!(
        "@@ -{},{} +{},{} @@\n",
        prefix + 1,
        old_end - prefix,
        prefix + 1,
        new_end - prefix
    ));
    for line in &old_lines[prefix..old_end] {
        out.push_str(&format!("-{}\n", line));
    }
    for line in &new_lines[prefix..new_end] {
        out.push_str(&format!("+{}\n", line));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diff_reports_changed_block() {
        let old = "a\nb\nc\n";
        let new = "a\nB\nc\n";
        let diff = unified_diff(old, new, "v1", "v2");
        assert!(diff.contains("-b"));
        assert!(diff.contains("+B"));
        assert!(diff.contains("--- v1"));
    }

    #[test]
    fn diff_empty_for_same_content() {
        assert!(unified_diff("a\n", "a\n", "v1", "v2").is_empty());
    }
}
