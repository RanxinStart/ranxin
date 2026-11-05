use std::collections::HashMap;

use chrono::{DateTime, Utc};
use serde_json::Value;
use sqlx::{PgConnection, PgPool};

use crate::config::Config;
use crate::error::AppError;

use super::format::{self, AnalyzeError, ParsedDocument};
use super::model::*;
use super::token;

const MAX_CONTENT_BYTES: usize = 512 * 1024;
const VERSION_KEEP: i64 = 50;
const TOKEN_ATTEMPTS: usize = 5;
const TOKEN_REUSE_INTERVAL_MINUTES: i64 = 5;

const CONFIG_COLUMNS: &str = "id, name, extension, head_revision_id, active_revision_id, created_at, updated_at";
const REVISION_COLUMNS: &str = "id, revision_no, content, is_valid, issues, note, created_at";
const OUTPUT_COLUMNS: &str =
    "id, config_id, name, pointer, include_key, enabled, created_at, updated_at";
const TOKEN_COLUMNS: &str = "id, output_id, token_ciphertext, label, expires_at, revoked_at, last_used_at, created_at";

fn is_unique_violation(err: &sqlx::Error) -> bool {
    err.as_database_error()
        .map(|db| db.is_unique_violation())
        .unwrap_or(false)
}

fn normalize_name(raw: &str) -> Result<String, AppError> {
    let name = raw.trim();
    if name.is_empty() {
        return Err(AppError::BadRequest("名称不能为空".to_string()));
    }
    if name.chars().count() > 200 {
        return Err(AppError::BadRequest("名称不能超过 200 个字符".to_string()));
    }
    Ok(name.to_string())
}

fn check_content_size(content: &str) -> Result<(), AppError> {
    if content.len() > MAX_CONTENT_BYTES {
        return Err(AppError::PayloadTooLarge(
            "配置文件超过 512 KiB 限制".to_string(),
        ));
    }
    Ok(())
}

fn has_errors(issues: &[Issue]) -> bool {
    issues.iter().any(Issue::is_error)
}

fn issues_json(issues: &[Issue]) -> Value {
    serde_json::to_value(issues).unwrap_or_else(|_| Value::Array(Vec::new()))
}

struct ValidationOutcome {
    issues: Vec<Issue>,
    parsed: Option<ParsedDocument>,
    valid: bool,
}

/// 校验语法 + 所有已启用 Output 的提取能力。
fn validate_content_with_outputs(
    extension: &str,
    content: &str,
    outputs: &[OutputRow],
) -> ValidationOutcome {
    let enabled: Vec<&OutputRow> = outputs.iter().filter(|output| output.enabled).collect();

    let parsed = match format::analyze(extension, content) {
        Ok(parsed) => Some(parsed),
        Err(AnalyzeError::Syntax(issue)) => {
            return ValidationOutcome {
                issues: vec![issue],
                parsed: None,
                valid: false,
            }
        }
        Err(AnalyzeError::Unsupported(issue)) => {
            let mut issues = Vec::new();
            let partial: Vec<&&OutputRow> = enabled
                .iter()
                .filter(|output| output.pointer.is_some())
                .collect();
            if partial.is_empty() {
                let mut warning = Issue::warning(
                    "CFG_YAML_UNSUPPORTED_STRUCTURE",
                    "该 YAML 结构暂不支持局部字段提取，完整文件输出仍可正常使用",
                );
                warning.line = issue.line;
                warning.column = issue.column;
                issues.push(warning);
            } else {
                for output in partial {
                    let mut attached = issue.clone();
                    attached.output_id = Some(output.id);
                    attached.output_name = Some(output.name.clone());
                    attached.pointer = output.pointer.clone();
                    issues.push(attached);
                }
            }
            let valid = !has_errors(&issues);
            return ValidationOutcome {
                issues,
                parsed: None,
                valid,
            };
        }
    };

    let mut issues = Vec::new();
    if parsed.is_some() {
        for output in enabled {
            let Some(pointer) = output.pointer.as_deref() else {
                continue;
            };
            if let Err(issue) = format::select(extension, content, pointer, output.include_key) {
                let mut issue = issue;
                issue.output_id = Some(output.id);
                issue.output_name = Some(output.name.clone());
                issue.pointer = Some(pointer.to_string());
                issues.push(issue);
            }
        }
    }

    ValidationOutcome {
        valid: !has_errors(&issues),
        issues,
        parsed,
    }
}

async fn fetch_config_row(
    conn: &mut PgConnection,
    id: i64,
    lock: bool,
) -> Result<ConfigRow, AppError> {
    let sql = if lock {
        format!(
            "SELECT {CONFIG_COLUMNS} FROM cfg_config WHERE id = $1 FOR UPDATE"
        )
    } else {
        format!("SELECT {CONFIG_COLUMNS} FROM cfg_config WHERE id = $1")
    };
    sqlx::query_as::<_, ConfigRow>(&sql)
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?
        .ok_or_else(|| AppError::NotFound("配置不存在".to_string()))
}

async fn fetch_outputs(
    conn: &mut PgConnection,
    config_id: i64,
) -> Result<Vec<OutputRow>, AppError> {
    let rows = sqlx::query_as::<_, OutputRow>(&format!(
        "SELECT {OUTPUT_COLUMNS} FROM cfg_output WHERE config_id = $1 ORDER BY id ASC"
    ))
    .bind(config_id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows)
}

async fn fetch_tokens(
    conn: &mut PgConnection,
    config_id: i64,
) -> Result<Vec<TokenRow>, AppError> {
    let rows = sqlx::query_as::<_, TokenRow>(
        "SELECT t.id, t.output_id, t.token_ciphertext, t.label, t.expires_at, t.revoked_at,
                t.last_used_at, t.created_at
         FROM cfg_output_token t
         JOIN cfg_output o ON o.id = t.output_id
         WHERE o.config_id = $1
         ORDER BY t.id DESC",
    )
    .bind(config_id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows)
}

fn token_view(app_config: &Config, key: &[u8; 32], extension: &str, row: &TokenRow) -> TokenView {
    let plaintext = token::decrypt_token(key, &row.token_ciphertext);
    TokenView {
        id: row.id,
        output_id: row.output_id,
        label: row.label.clone(),
        expires_at: row.expires_at,
        revoked_at: row.revoked_at,
        last_used_at: row.last_used_at,
        created_at: row.created_at,
        active: row.active(),
        url: plaintext
            .as_deref()
            .map(|value| token::public_url(app_config, value, extension)),
        token: plaintext,
    }
}

fn output_views(
    app_config: &Config,
    key: &[u8; 32],
    extension: &str,
    outputs: Vec<OutputRow>,
    tokens: Vec<TokenRow>,
) -> Vec<OutputView> {
    let mut by_output: HashMap<i64, Vec<TokenView>> = HashMap::new();
    for row in tokens {
        by_output
            .entry(row.output_id)
            .or_default()
            .push(token_view(app_config, key, extension, &row));
    }
    outputs
        .into_iter()
        .map(|output| OutputView {
            id: output.id,
            config_id: output.config_id,
            name: output.name,
            pointer: output.pointer,
            include_key: output.include_key,
            enabled: output.enabled,
            created_at: output.created_at,
            updated_at: output.updated_at,
            tokens: by_output.remove(&output.id).unwrap_or_default(),
        })
        .collect()
}

fn revision_summary(row: &RevisionRow, head: Option<i64>, active: Option<i64>) -> RevisionSummary {
    RevisionSummary {
        id: row.id,
        revision_no: row.revision_no,
        is_valid: row.is_valid,
        is_head: head == Some(row.id),
        is_active: active == Some(row.id),
        note: row.note.clone(),
        created_at: row.created_at,
        issues: row.issue_list(),
    }
}

async fn load_detail(
    pool: &PgPool,
    app_config: &Config,
    config: ConfigRow,
) -> Result<ConfigDetail, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;

    let head = match config.head_revision_id {
        Some(id) => sqlx::query_as::<_, RevisionRow>(&format!(
            "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?,
        None => None,
    };
    let active = match config.active_revision_id {
        Some(id) => sqlx::query_as::<_, RevisionRow>(&format!(
            "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1"
        ))
        .bind(id)
        .fetch_optional(&mut *conn)
        .await?,
        None => None,
    };

    let outputs = fetch_outputs(&mut conn, config.id).await?;
    let output_count = outputs.len() as i64;
    let tokens = fetch_tokens(&mut conn, config.id).await?;
    let output_views = output_views(app_config, &key, &config.extension, outputs, tokens);

    let tree = head.as_ref().and_then(|row| {
        format::analyze(&config.extension, &row.content)
            .ok()
            .map(|parsed| parsed.tree)
    });

    let status = if config.active_revision_id.is_none() {
        "inactive"
    } else if config.head_revision_id == config.active_revision_id {
        "synced"
    } else {
        "draft"
    };

    Ok(ConfigDetail {
        id: config.id,
        name: config.name,
        extension: config.extension,
        head_revision_id: config.head_revision_id,
        active_revision_id: config.active_revision_id,
        created_at: config.created_at,
        updated_at: config.updated_at,
        output_count,
        status: status.to_string(),
        head_valid: head.as_ref().map(|row| row.is_valid),
        head: head.map(|row| RevisionDetail {
            summary: revision_summary(
                &row,
                config.head_revision_id,
                config.active_revision_id,
            ),
            content: row.content,
        }),
        active: active
            .map(|row| revision_summary(&row, config.head_revision_id, config.active_revision_id)),
        outputs: output_views,
        tree,
    })
}

pub async fn list_configs(pool: &PgPool) -> Result<Vec<ConfigSummary>, AppError> {
    let rows = sqlx::query_as::<_, ConfigSummaryRow>(
        "SELECT c.id, c.name, c.extension, c.head_revision_id, c.active_revision_id,
                c.created_at, c.updated_at,
                (SELECT COUNT(*) FROM cfg_output o WHERE o.config_id = c.id) AS output_count,
                h.is_valid AS head_valid
         FROM cfg_config c
         LEFT JOIN cfg_config_revision h ON h.id = c.head_revision_id
         ORDER BY c.updated_at DESC, c.id DESC",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows.into_iter().map(ConfigSummary::from).collect())
}

pub async fn get_config_detail(
    pool: &PgPool,
    app_config: &Config,
    id: i64,
) -> Result<ConfigDetail, AppError> {
    let mut conn = pool.acquire().await?;
    let config = fetch_config_row(&mut conn, id, false).await?;
    drop(conn);
    load_detail(pool, app_config, config).await
}

pub async fn create_config(
    pool: &PgPool,
    app_config: &Config,
    req: CreateConfigReq,
) -> Result<ConfigDetail, AppError> {
    let name = normalize_name(&req.name)?;
    let extension = format::normalize_extension(&req.extension)
        .ok_or_else(|| AppError::BadRequest("仅支持 yaml、yml、json 后缀".to_string()))?;

    let content = req.content;
    if let Some(content) = content.as_deref() {
        check_content_size(content)?;
    }

    let row = sqlx::query_as::<_, ConfigRow>(&format!(
        "INSERT INTO cfg_config (name, extension) VALUES ($1, $2) RETURNING {CONFIG_COLUMNS}"
    ))
    .bind(&name)
    .bind(extension)
    .fetch_one(pool)
    .await
    .map_err(|err| {
        if is_unique_violation(&err) {
            AppError::BadRequest("同名同后缀的配置已存在".to_string())
        } else {
            AppError::from(err)
        }
    })?;

    if let Some(content) = content {
        save_content(
            pool,
            app_config,
            row.id,
            SaveContentReq {
                content,
                expected_head_revision_id: None,
                note: req.note,
            },
        )
        .await?;
    }

    get_config_detail(pool, app_config, row.id).await
}

pub async fn update_config(
    pool: &PgPool,
    app_config: &Config,
    id: i64,
    req: UpdateConfigReq,
) -> Result<ConfigDetail, AppError> {
    if let Some(name) = req.name {
        let name = normalize_name(&name)?;
        sqlx::query("UPDATE cfg_config SET name = $1, updated_at = NOW() WHERE id = $2")
            .bind(name)
            .bind(id)
            .execute(pool)
            .await
            .map_err(|err| {
                if is_unique_violation(&err) {
                    AppError::BadRequest("同名同后缀的配置已存在".to_string())
                } else {
                    AppError::from(err)
                }
            })?;
    }
    get_config_detail(pool, app_config, id).await
}

pub async fn delete_config(pool: &PgPool, id: i64) -> Result<(), AppError> {
    let result = sqlx::query("DELETE FROM cfg_config WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("配置不存在".to_string()));
    }
    Ok(())
}

pub async fn save_content(
    pool: &PgPool,
    _app_config: &Config,
    id: i64,
    req: SaveContentReq,
) -> Result<SaveResult, AppError> {
    check_content_size(&req.content)?;
    let mut tx = pool.begin().await?;
    let config = fetch_config_row(&mut *tx, id, true).await?;
    if config.head_revision_id != req.expected_head_revision_id {
        return Err(AppError::Conflict(
            "配置已被其他保存更新，请刷新后重试".to_string(),
        ));
    }

    let outputs = fetch_outputs(&mut *tx, id).await?;
    let outcome = validate_content_with_outputs(&config.extension, &req.content, &outputs);

    let revision_no: i32 = sqlx::query_scalar(
        "SELECT COALESCE(MAX(revision_no), 0) + 1 FROM cfg_config_revision WHERE config_id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;

    let revision = sqlx::query_as::<_, RevisionRow>(&format!(
        "INSERT INTO cfg_config_revision (config_id, revision_no, content, is_valid, issues, note)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING {REVISION_COLUMNS}"
    ))
    .bind(id)
    .bind(revision_no)
    .bind(&req.content)
    .bind(outcome.valid)
    .bind(issues_json(&outcome.issues))
    .bind(&req.note)
    .fetch_one(&mut *tx)
    .await?;

    let activated = outcome.valid;
    sqlx::query(
        "UPDATE cfg_config
         SET head_revision_id = $2,
             active_revision_id = CASE WHEN $3 THEN $2 ELSE active_revision_id END,
             updated_at = NOW()
         WHERE id = $1",
    )
    .bind(id)
    .bind(revision.id)
    .bind(activated)
    .execute(&mut *tx)
    .await?;

    trim_revisions(&mut tx, id, Some(revision.id), if activated {
        Some(revision.id)
    } else {
        config.active_revision_id
    })
    .await?;

    tx.commit().await?;

    Ok(SaveResult {
        revision_id: revision.id,
        revision_no: revision.revision_no,
        head_revision_id: Some(revision.id),
        active_revision_id: if activated {
            Some(revision.id)
        } else {
            config.active_revision_id
        },
        activated,
        issues: outcome.issues,
    })
}

async fn trim_revisions(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    config_id: i64,
    head: Option<i64>,
    active: Option<i64>,
) -> Result<(), AppError> {
    sqlx::query(
        "WITH keep AS (
             SELECT id FROM (
                 SELECT id FROM cfg_config_revision
                 WHERE config_id = $1
                 ORDER BY revision_no DESC
                 LIMIT $2
             ) recent
             UNION
             SELECT id FROM cfg_config_revision WHERE config_id = $1 AND id = $3
             UNION
             SELECT id FROM cfg_config_revision WHERE config_id = $1 AND id = $4
         )
         DELETE FROM cfg_config_revision
         WHERE config_id = $1 AND id NOT IN (SELECT id FROM keep)",
    )
    .bind(config_id)
    .bind(VERSION_KEEP)
    .bind(head)
    .bind(active)
    .execute(&mut **tx)
    .await?;
    Ok(())
}

pub async fn validate_content(
    pool: &PgPool,
    id: i64,
    req: ValidateContentReq,
) -> Result<ValidateResult, AppError> {
    check_content_size(&req.content)?;
    let mut conn = pool.acquire().await?;
    let config = fetch_config_row(&mut conn, id, false).await?;
    let outputs = fetch_outputs(&mut conn, id).await?;
    drop(conn);

    let outcome = validate_content_with_outputs(&config.extension, &req.content, &outputs);
    Ok(ValidateResult {
        valid: outcome.valid,
        issues: outcome.issues,
        tree: outcome.parsed.map(|parsed| parsed.tree),
        head_revision_id: config.head_revision_id,
        active_revision_id: config.active_revision_id,
    })
}

pub async fn list_revisions(
    pool: &PgPool,
    id: i64,
) -> Result<Vec<RevisionSummary>, AppError> {
    let mut conn = pool.acquire().await?;
    let config = fetch_config_row(&mut conn, id, false).await?;
    let rows = sqlx::query_as::<_, RevisionRow>(&format!(
        "SELECT {REVISION_COLUMNS} FROM cfg_config_revision
         WHERE config_id = $1 ORDER BY revision_no DESC"
    ))
    .bind(id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows
        .iter()
        .map(|row| revision_summary(row, config.head_revision_id, config.active_revision_id))
        .collect())
}

pub async fn get_revision(
    pool: &PgPool,
    config_id: i64,
    revision_id: i64,
) -> Result<RevisionDetail, AppError> {
    let mut conn = pool.acquire().await?;
    let config = fetch_config_row(&mut conn, config_id, false).await?;
    let row = sqlx::query_as::<_, RevisionRow>(&format!(
        "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1 AND config_id = $2"
    ))
    .bind(revision_id)
    .bind(config_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("版本不存在".to_string()))?;
    Ok(RevisionDetail {
        summary: revision_summary(&row, config.head_revision_id, config.active_revision_id),
        content: row.content,
    })
}

pub async fn diff_revisions(
    pool: &PgPool,
    config_id: i64,
    from: i64,
    to: i64,
) -> Result<String, AppError> {
    let mut conn = pool.acquire().await?;
    fetch_config_row(&mut conn, config_id, false).await?;
    let from_row = sqlx::query_as::<_, RevisionRow>(&format!(
        "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1 AND config_id = $2"
    ))
    .bind(from)
    .bind(config_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("对比的起始版本不存在".to_string()))?;
    let to_row = sqlx::query_as::<_, RevisionRow>(&format!(
        "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1 AND config_id = $2"
    ))
    .bind(to)
    .bind(config_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("对比的目标版本不存在".to_string()))?;

    Ok(unified_diff(
        &from_row.content,
        &to_row.content,
        &format!("revision-{}", from_row.revision_no),
        &format!("revision-{}", to_row.revision_no),
    ))
}

pub fn unified_diff(old: &str, new: &str, old_label: &str, new_label: &str) -> String {
    let old_lines: Vec<&str> = old.lines().collect();
    let new_lines: Vec<&str> = new.lines().collect();
    let mut output = String::new();
    output.push_str(&format!("--- {old_label}\n"));
    output.push_str(&format!("+++ {new_label}\n"));
    output.push_str(&format!(
        "@@ -1,{} +1,{} @@\n",
        old_lines.len(),
        new_lines.len()
    ));

    if old_lines.len().saturating_mul(new_lines.len()) > 4_000_000 {
        for line in &old_lines {
            output.push_str(&format!("-{line}\n"));
        }
        for line in &new_lines {
            output.push_str(&format!("+{line}\n"));
        }
        return output;
    }

    let mut dp = vec![vec![0usize; new_lines.len() + 1]; old_lines.len() + 1];
    for i in (0..old_lines.len()).rev() {
        for j in (0..new_lines.len()).rev() {
            dp[i][j] = if old_lines[i] == new_lines[j] {
                dp[i + 1][j + 1] + 1
            } else {
                dp[i + 1][j].max(dp[i][j + 1])
            };
        }
    }
    let (mut i, mut j) = (0usize, 0usize);
    while i < old_lines.len() && j < new_lines.len() {
        if old_lines[i] == new_lines[j] {
            output.push_str(&format!(" {}\n", old_lines[i]));
            i += 1;
            j += 1;
        } else if dp[i + 1][j] >= dp[i][j + 1] {
            output.push_str(&format!("-{}\n", old_lines[i]));
            i += 1;
        } else {
            output.push_str(&format!("+{}\n", new_lines[j]));
            j += 1;
        }
    }
    while i < old_lines.len() {
        output.push_str(&format!("-{}\n", old_lines[i]));
        i += 1;
    }
    while j < new_lines.len() {
        output.push_str(&format!("+{}\n", new_lines[j]));
        j += 1;
    }
    output
}

pub async fn restore_revision(
    pool: &PgPool,
    app_config: &Config,
    config_id: i64,
    req: RestoreReq,
) -> Result<SaveResult, AppError> {
    let mut conn = pool.acquire().await?;
    fetch_config_row(&mut conn, config_id, false).await?;
    let row = sqlx::query_as::<_, RevisionRow>(&format!(
        "SELECT {REVISION_COLUMNS} FROM cfg_config_revision WHERE id = $1 AND config_id = $2"
    ))
    .bind(req.revision_id)
    .bind(config_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("版本不存在".to_string()))?;
    drop(conn);

    let note = if req.note.trim().is_empty() {
        format!("恢复版本 #{}", row.revision_no)
    } else {
        req.note
    };

    save_content(
        pool,
        app_config,
        config_id,
        SaveContentReq {
            content: row.content,
            expected_head_revision_id: req.expected_head_revision_id,
            note,
        },
    )
    .await
}

async fn fetch_output_row(conn: &mut PgConnection, id: i64) -> Result<OutputRow, AppError> {
    sqlx::query_as::<_, OutputRow>(&format!(
        "SELECT {OUTPUT_COLUMNS} FROM cfg_output WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("Output 不存在".to_string()))
}

async fn active_content(
    conn: &mut PgConnection,
    config: &ConfigRow,
) -> Result<Option<String>, AppError> {
    let Some(revision_id) = config.active_revision_id else {
        return Ok(None);
    };
    let content = sqlx::query_scalar::<_, String>(
        "SELECT content FROM cfg_config_revision WHERE id = $1",
    )
    .bind(revision_id)
    .fetch_optional(&mut *conn)
    .await?;
    Ok(content)
}

pub async fn list_outputs(
    pool: &PgPool,
    app_config: &Config,
    config_id: i64,
) -> Result<Vec<OutputView>, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;
    let config = fetch_config_row(&mut conn, config_id, false).await?;
    let outputs = fetch_outputs(&mut conn, config_id).await?;
    let tokens = fetch_tokens(&mut conn, config_id).await?;
    Ok(output_views(
        app_config,
        &key,
        &config.extension,
        outputs,
        tokens,
    ))
}

pub async fn create_output(
    pool: &PgPool,
    app_config: &Config,
    config_id: i64,
    req: CreateOutputReq,
) -> Result<OutputView, AppError> {
    let name = normalize_name(&req.name)?;
    if let Some(pointer) = req.pointer.as_deref() {
        format::parse_pointer(pointer).map_err(|issue| AppError::Unprocessable(issue.message))?;
    }

    let key = token::derive_key(app_config);
    let mut tx = pool.begin().await?;
    let config = fetch_config_row(&mut *tx, config_id, false).await?;

    if req.enabled {
        let content = active_content(&mut *tx, &config).await?;
        let Some(content) = content else {
            return Err(AppError::Unprocessable(
                "当前没有生效版本，只能创建停用 Output".to_string(),
            ));
        };
        if let Some(pointer) = req.pointer.as_deref() {
            format::select(&config.extension, &content, pointer, req.include_key).map_err(
                |issue| AppError::Unprocessable(issue.message),
            )?;
        }
    }

    let output = sqlx::query_as::<_, OutputRow>(&format!(
        "INSERT INTO cfg_output (config_id, name, pointer, include_key, enabled)
         VALUES ($1, $2, $3, $4, $5) RETURNING {OUTPUT_COLUMNS}"
    ))
    .bind(config_id)
    .bind(name)
    .bind(req.pointer)
    .bind(req.include_key)
    .bind(req.enabled)
    .fetch_one(&mut *tx)
    .await
    .map_err(|err| {
        if is_unique_violation(&err) {
            AppError::BadRequest("同一配置下 Output 名称已存在".to_string())
        } else {
            AppError::from(err)
        }
    })?;

    let (token_row, _) = insert_token(&mut *tx, &key, output.id, "默认", None).await?;
    tx.commit().await?;

    Ok(output_views(
        app_config,
        &key,
        &config.extension,
        vec![output],
        vec![token_row],
    )
    .remove(0))
}

pub async fn update_output(
    pool: &PgPool,
    app_config: &Config,
    output_id: i64,
    req: UpdateOutputReq,
) -> Result<OutputView, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;
    let existing = fetch_output_row(&mut conn, output_id).await?;
    let config = fetch_config_row(&mut conn, existing.config_id, false).await?;
    let tokens = fetch_tokens(&mut conn, existing.config_id).await?;

    let name = match req.name {
        Some(name) => normalize_name(&name)?,
        None => existing.name.clone(),
    };

    let (pointer, pointer_changed) = match req.pointer {
        Some(pointer) => (pointer, true),
        None => (existing.pointer.clone(), false),
    };
    if let Some(pointer) = pointer.as_deref() {
        format::parse_pointer(pointer).map_err(|issue| AppError::Unprocessable(issue.message))?;
    }
    let include_key = req.include_key.unwrap_or(existing.include_key);
    let enabled = req.enabled.unwrap_or(existing.enabled);

    let needs_validation = enabled
        && (pointer_changed || include_key != existing.include_key || !existing.enabled);
    if needs_validation {
        let content = active_content(&mut conn, &config).await?;
        let Some(content) = content else {
            return Err(AppError::Unprocessable(
                "当前没有生效版本，无法启用 Output".to_string(),
            ));
        };
        if let Some(pointer) = pointer.as_deref() {
            format::select(&config.extension, &content, pointer, include_key)
                .map_err(|issue| AppError::Unprocessable(issue.message))?;
        }
    }

    let updated = sqlx::query_as::<_, OutputRow>(&format!(
        "UPDATE cfg_output SET name = $2, pointer = $3, include_key = $4, enabled = $5, updated_at = NOW()
         WHERE id = $1 RETURNING {OUTPUT_COLUMNS}"
    ))
    .bind(output_id)
    .bind(name)
    .bind(pointer)
    .bind(include_key)
    .bind(enabled)
    .fetch_one(&mut *conn)
    .await
    .map_err(|err| {
        if is_unique_violation(&err) {
            AppError::BadRequest("同一配置下 Output 名称已存在".to_string())
        } else {
            AppError::from(err)
        }
    })?;

    Ok(output_views(
        app_config,
        &key,
        &config.extension,
        vec![updated],
        tokens,
    )
    .remove(0))
}

pub async fn delete_output(pool: &PgPool, output_id: i64) -> Result<(), AppError> {
    let result = sqlx::query("DELETE FROM cfg_output WHERE id = $1")
        .bind(output_id)
        .execute(pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(AppError::NotFound("Output 不存在".to_string()));
    }
    Ok(())
}

pub async fn preview_output(
    pool: &PgPool,
    output_id: i64,
    req: PreviewReq,
) -> Result<PreviewResult, AppError> {
    let mut conn = pool.acquire().await?;
    let output = fetch_output_row(&mut conn, output_id).await?;
    let config = fetch_config_row(&mut conn, output.config_id, false).await?;
    let revision_id = req.revision_id.or(config.active_revision_id);
    let Some(revision_id) = revision_id else {
        return Err(AppError::NotFound("当前没有可预览的生效版本".to_string()));
    };
    let content = sqlx::query_scalar::<_, String>(
        "SELECT content FROM cfg_config_revision WHERE id = $1 AND config_id = $2",
    )
    .bind(revision_id)
    .bind(config.id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("版本不存在".to_string()))?;

    let body = format::build_output(
        &config.extension,
        &content,
        output.pointer.as_deref(),
        output.include_key,
    )
    .map_err(|issue| AppError::Unprocessable(issue.message))?;

    Ok(PreviewResult {
        content: body,
        content_type: format::content_type(&config.extension).to_string(),
    })
}

pub async fn list_output_tokens(
    pool: &PgPool,
    app_config: &Config,
    output_id: i64,
) -> Result<Vec<TokenView>, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;
    let output = fetch_output_row(&mut conn, output_id).await?;
    let config = fetch_config_row(&mut conn, output.config_id, false).await?;
    let rows = sqlx::query_as::<_, TokenRow>(&format!(
        "SELECT {TOKEN_COLUMNS} FROM cfg_output_token WHERE output_id = $1 ORDER BY id DESC"
    ))
    .bind(output_id)
    .fetch_all(&mut *conn)
    .await?;
    Ok(rows
        .iter()
        .map(|row| token_view(app_config, &key, &config.extension, row))
        .collect())
}

pub async fn create_output_token(
    pool: &PgPool,
    app_config: &Config,
    output_id: i64,
    req: CreateTokenReq,
) -> Result<TokenView, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;
    let output = fetch_output_row(&mut conn, output_id).await?;
    let config = fetch_config_row(&mut conn, output.config_id, false).await?;
    let label = if req.label.trim().is_empty() {
        "新建 Token".to_string()
    } else {
        req.label.trim().to_string()
    };
    let (row, _) = insert_token(&mut conn, &key, output_id, &label, req.expires_at).await?;
    Ok(token_view(app_config, &key, &config.extension, &row))
}

pub async fn rotate_token(
    pool: &PgPool,
    app_config: &Config,
    token_id: i64,
) -> Result<TokenView, AppError> {
    let key = token::derive_key(app_config);
    let mut tx = pool.begin().await?;
    let old = sqlx::query_as::<_, TokenRow>(&format!(
        "SELECT {TOKEN_COLUMNS} FROM cfg_output_token WHERE id = $1"
    ))
    .bind(token_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("Token 不存在".to_string()))?;

    let output = fetch_output_row(&mut *tx, old.output_id).await?;
    let config = fetch_config_row(&mut *tx, output.config_id, false).await?;

    sqlx::query(
        "UPDATE cfg_output_token SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = $1",
    )
    .bind(token_id)
    .execute(&mut *tx)
    .await?;

    let expires_at = if old.active() { old.expires_at } else { None };
    let label = if old.label.trim().is_empty() {
        "轮换 Token".to_string()
    } else {
        old.label.clone()
    };
    let (new_row, _) =
        insert_token(&mut *tx, &key, old.output_id, &label, expires_at).await?;
    tx.commit().await?;
    Ok(token_view(app_config, &key, &config.extension, &new_row))
}

pub async fn revoke_token(
    pool: &PgPool,
    app_config: &Config,
    token_id: i64,
) -> Result<TokenView, AppError> {
    let key = token::derive_key(app_config);
    let mut conn = pool.acquire().await?;
    let row = sqlx::query_as::<_, TokenRow>(&format!(
        "SELECT {TOKEN_COLUMNS} FROM cfg_output_token WHERE id = $1"
    ))
    .bind(token_id)
    .fetch_optional(&mut *conn)
    .await?
    .ok_or_else(|| AppError::NotFound("Token 不存在".to_string()))?;
    sqlx::query(
        "UPDATE cfg_output_token SET revoked_at = COALESCE(revoked_at, NOW()) WHERE id = $1",
    )
    .bind(token_id)
    .execute(&mut *conn)
    .await?;
    let output = fetch_output_row(&mut conn, row.output_id).await?;
    let config = fetch_config_row(&mut conn, output.config_id, false).await?;
    let refreshed = sqlx::query_as::<_, TokenRow>(&format!(
        "SELECT {TOKEN_COLUMNS} FROM cfg_output_token WHERE id = $1"
    ))
    .bind(token_id)
    .fetch_one(&mut *conn)
    .await?;
    Ok(token_view(app_config, &key, &config.extension, &refreshed))
}

async fn insert_token(
    conn: &mut PgConnection,
    key: &[u8; 32],
    output_id: i64,
    label: &str,
    expires_at: Option<DateTime<Utc>>,
) -> Result<(TokenRow, String), AppError> {
    for _ in 0..TOKEN_ATTEMPTS {
        let plaintext = token::generate_token();
        let hash = token::hash_token(&plaintext);
        let ciphertext = token::encrypt_token(key, &plaintext).map_err(AppError::Internal)?;
        let result = sqlx::query_as::<_, TokenRow>(&format!(
            "INSERT INTO cfg_output_token (output_id, token_hash, token_ciphertext, label, expires_at)
             VALUES ($1, $2, $3, $4, $5) RETURNING {TOKEN_COLUMNS}"
        ))
        .bind(output_id)
        .bind(hash)
        .bind(ciphertext)
        .bind(label)
        .bind(expires_at)
        .fetch_one(&mut *conn)
        .await;
        match result {
            Ok(row) => return Ok((row, plaintext)),
            Err(err) if is_unique_violation(&err) => continue,
            Err(err) => return Err(err.into()),
        }
    }
    Err(AppError::Internal(
        "Token 生成连续冲突，请重试".to_string(),
    ))
}

pub struct PublicOutput {
    pub body: String,
    pub content_type: &'static str,
}

#[derive(Debug, sqlx::FromRow)]
struct PublicLookup {
    token_id: i64,
    revoked_at: Option<DateTime<Utc>>,
    expires_at: Option<DateTime<Utc>>,
    output_enabled: bool,
    pointer: Option<String>,
    include_key: bool,
    config_id: i64,
    extension: String,
    active_revision_id: Option<i64>,
}

pub async fn resolve_public(
    pool: &PgPool,
    token_plaintext: &str,
    extension: &str,
) -> Result<PublicOutput, AppError> {
    let hash = token::hash_token(token_plaintext);
    let lookup = sqlx::query_as::<_, PublicLookup>(
        "SELECT t.id AS token_id, t.revoked_at, t.expires_at,
                o.enabled AS output_enabled, o.pointer, o.include_key,
                c.id AS config_id, c.extension, c.active_revision_id
         FROM cfg_output_token t
         JOIN cfg_output o ON o.id = t.output_id
         JOIN cfg_config c ON c.id = o.config_id
         WHERE t.token_hash = $1",
    )
    .bind(hash)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound("输出不存在".to_string()))?;

    let not_found = || AppError::NotFound("输出不存在".to_string());
    if lookup.revoked_at.is_some() {
        return Err(not_found());
    }
    if lookup
        .expires_at
        .map(|expires| expires <= Utc::now())
        .unwrap_or(false)
    {
        return Err(not_found());
    }
    if !lookup.output_enabled || lookup.extension != extension {
        return Err(not_found());
    }
    let Some(revision_id) = lookup.active_revision_id else {
        return Err(not_found());
    };

    let content = sqlx::query_scalar::<_, String>(
        "SELECT content FROM cfg_config_revision WHERE id = $1 AND config_id = $2",
    )
    .bind(revision_id)
    .bind(lookup.config_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(not_found)?;

    let body = format::build_output(
        &lookup.extension,
        &content,
        lookup.pointer.as_deref(),
        lookup.include_key,
    )
    .map_err(|_| not_found())?;

    sqlx::query(&format!(
        "UPDATE cfg_output_token
         SET last_used_at = NOW()
         WHERE id = $1
           AND (last_used_at IS NULL
                OR last_used_at < NOW() - INTERVAL '{TOKEN_REUSE_INTERVAL_MINUTES} minutes')"
    ))
    .bind(lookup.token_id)
    .execute(pool)
    .await?;

    Ok(PublicOutput {
        body,
        content_type: format::content_type(&lookup.extension),
    })
}

pub fn formats() -> Vec<FormatInfo> {
    vec![
        FormatInfo {
            extension: "yaml",
            label: "YAML",
            capabilities: vec!["syntax", "tree", "partial"],
        },
        FormatInfo {
            extension: "yml",
            label: "YAML",
            capabilities: vec!["syntax", "tree", "partial"],
        },
        FormatInfo {
            extension: "json",
            label: "JSON",
            capabilities: vec!["syntax", "tree", "partial"],
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn output(id: i64, pointer: Option<&str>, enabled: bool) -> OutputRow {
        OutputRow {
            id,
            config_id: 1,
            name: format!("output-{id}"),
            pointer: pointer.map(str::to_string),
            include_key: false,
            enabled,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        }
    }

    #[test]
    fn valid_content_with_full_outputs_only() {
        let outcome =
            validate_content_with_outputs("yaml", "a: 1\n", &[output(1, None, true)]);
        assert!(outcome.valid);
        assert!(outcome.issues.is_empty());
        assert!(outcome.parsed.is_some());
    }

    #[test]
    fn missing_pointer_blocks_activation() {
        let outcome =
            validate_content_with_outputs("yaml", "a: 1\n", &[output(1, Some("/b"), true)]);
        assert!(!outcome.valid);
        assert_eq!(outcome.issues[0].code, "CFG_PATH_NOT_FOUND");
        assert_eq!(outcome.issues[0].output_id, Some(1));
    }

    #[test]
    fn disabled_output_is_not_validated() {
        let outcome =
            validate_content_with_outputs("yaml", "a: 1\n", &[output(2, Some("/b"), false)]);
        assert!(outcome.valid);
    }

    #[test]
    fn syntax_error_blocks_activation() {
        let outcome = validate_content_with_outputs("yaml", "a: [1\n", &[]);
        assert!(!outcome.valid);
        assert_eq!(outcome.issues[0].code, "CFG_SYNTAX_INVALID");
        assert!(outcome.parsed.is_none());
    }

    #[test]
    fn unsupported_structure_allows_full_output() {
        let outcome = validate_content_with_outputs("yaml", "1: a\n", &[output(1, None, true)]);
        assert!(outcome.valid, "完整输出只需原文，不应被结构限制阻断");
        assert_eq!(outcome.issues[0].severity, Severity::Warning);
    }

    #[test]
    fn unsupported_structure_blocks_partial_output() {
        let outcome =
            validate_content_with_outputs("yaml", "1: a\n", &[output(1, Some("/a"), true)]);
        assert!(!outcome.valid);
        assert_eq!(
            outcome.issues[0].code,
            "CFG_YAML_UNSUPPORTED_STRUCTURE"
        );
    }

    #[test]
    fn diff_contains_changed_lines() {
        let diff = unified_diff("a\nb\n", "a\nc\n", "old", "new");
        assert!(diff.contains("--- old"));
        assert!(diff.contains("+++ new"));
        assert!(diff.contains("-b"));
        assert!(diff.contains("+c"));
    }

    #[test]
    fn diff_handles_large_input_without_dp() {
        let old = "a\n".repeat(3000);
        let new = "b\n".repeat(3000);
        let diff = unified_diff(&old, &new, "old", "new");
        assert!(diff.contains("-a"));
        assert!(diff.contains("+b"));
    }
}
