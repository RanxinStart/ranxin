use super::{
    model::{Release, Revision},
    review, storage,
};
use crate::{
    error::{Error, Result},
    state::AppState,
};
use axum::http::StatusCode;
use ranxin_skill::package::{read_package, repack, sha256, valid_name, valid_version};
use uuid::Uuid;

const RELEASE_FIELDS: &str = "SELECT r.name, r.version, v.description, v.file_id, v.sha256, s.tags,
    r.published_at, COALESCE(s.active_version = r.version, false) AS active
    FROM skill_releases r JOIN skills s ON s.name = r.name
    JOIN skill_revisions v ON v.id = r.revision_id";

pub async fn catalog(
    state: &AppState,
    query: Option<&str>,
    tags: &[String],
) -> Result<Vec<Release>> {
    let query = query.unwrap_or("").trim();
    if query.len() > 256 {
        return Err(Error::bad("搜索词过长"));
    }
    Ok(sqlx::query_as(&format!("{RELEASE_FIELDS} WHERE r.version = s.active_version
        AND (strpos(lower(r.name), lower($1)) > 0 OR strpos(lower(v.description), lower($1)) > 0 OR $1 = '')
        AND s.tags @> $2
        ORDER BY r.name LIMIT 100"))
        .bind(query).bind(tags).fetch_all(&state.pool).await?)
}

pub async fn resolve(state: &AppState, name: &str, version: Option<&str>) -> Result<Release> {
    validate(name, version)?;
    sqlx::query_as(&format!(
        "{RELEASE_FIELDS} WHERE r.name = $1 AND r.version = COALESCE($2, s.active_version)"
    ))
    .bind(name)
    .bind(version)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(Error::missing)
}

pub async fn history(state: &AppState, name: &str) -> Result<Vec<Release>> {
    validate(name, None)?;
    Ok(sqlx::query_as(&format!(
        "{RELEASE_FIELDS} WHERE r.name = $1 ORDER BY r.published_at DESC LIMIT 100"
    ))
    .bind(name)
    .fetch_all(&state.pool)
    .await?)
}

pub async fn revisions(state: &AppState) -> Result<Vec<Revision>> {
    Ok(sqlx::query_as(
        "SELECT * FROM (
            SELECT DISTINCT ON (draft.name, draft.version) draft.*
            FROM skill_revisions draft
            WHERE NOT EXISTS (
                SELECT 1 FROM skill_releases release
                WHERE release.name = draft.name AND release.version = draft.version
            )
            ORDER BY draft.name, draft.version, draft.created_at DESC, draft.id DESC
        ) latest ORDER BY created_at DESC, id DESC LIMIT 100",
    )
    .fetch_all(&state.pool)
    .await?)
}

pub async fn revision(state: &AppState, id: Uuid) -> Result<Revision> {
    sqlx::query_as("SELECT * FROM skill_revisions WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(Error::missing)
}

fn validate(name: &str, version: Option<&str>) -> Result<()> {
    if !valid_name(name) || version.is_some_and(|version| !valid_version(version)) {
        return Err(Error::bad("技能名称或版本格式无效"));
    }
    Ok(())
}

pub async fn upload(
    state: &AppState,
    actor: i32,
    version: String,
    tags: Vec<String>,
    data: axum::body::Bytes,
) -> Result<Revision> {
    if !valid_version(&version) {
        return Err(Error::bad("版本需采用 1.2.3 格式"));
    }
    let (info, package, digest) = tokio::task::spawn_blocking(move || {
        let parsed = read_package(&data).map_err(Error::bad)?;
        let package = repack(&parsed).map_err(Error::bad)?;
        let digest = sha256(&package);
        Ok::<_, Error>((parsed.info, package, digest))
    })
    .await
    .map_err(|_| Error::unavailable("技能包处理失败"))??;

    let file = storage::store(state, package, &digest).await?;
    let mut tx = state.pool.begin().await?;
    sqlx::query("INSERT INTO skills (name) VALUES ($1) ON CONFLICT DO NOTHING")
        .bind(&info.name)
        .execute(&mut *tx)
        .await?;
    lock_skill(&mut tx, &info.name).await?;
    let existing: Option<Revision> = sqlx::query_as(
        "SELECT * FROM skill_revisions WHERE name = $1 AND version = $2 AND sha256 = $3",
    )
    .bind(&info.name)
    .bind(&version)
    .bind(&digest)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(existing) = existing.as_ref().filter(|existing| existing.tags == tags) {
        tx.commit().await?;
        return Ok(existing.clone());
    }
    let released: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM skill_releases WHERE name = $1 AND version = $2)",
    )
    .bind(&info.name)
    .bind(&version)
    .fetch_one(&mut *tx)
    .await?;
    if released {
        return Err(conflict("该版本已经发布，请使用新版本号"));
    }
    if let Some(existing) = existing {
        require_latest(&mut tx, &existing).await?;
        let revision: Revision =
            sqlx::query_as("UPDATE skill_revisions SET tags = $2 WHERE id = $1 RETURNING *")
                .bind(existing.id)
                .bind(tags)
                .fetch_one(&mut *tx)
                .await?;
        audit(&mut tx, actor, "skill.tags", &revision.id.to_string()).await?;
        tx.commit().await?;
        return Ok(revision);
    }
    let revision: Revision = sqlx::query_as(
        "INSERT INTO skill_revisions (id, name, version, description, file_id, sha256, author_id, tags)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(info.name)
    .bind(version)
    .bind(info.description)
    .bind(file.id)
    .bind(digest)
    .bind(actor)
    .bind(tags)
    .fetch_one(&mut *tx)
    .await?;
    audit(&mut tx, actor, "skill.upload", &revision.id.to_string()).await?;
    tx.commit().await?;
    Ok(revision)
}

pub async fn review(state: &AppState, actor: i32, id: Uuid) -> Result<Revision> {
    let current = revision(state, id).await?;
    if current.review.is_some() {
        return Ok(current);
    }
    let bytes = storage::load(state, current.file_id, &current.sha256).await?;
    let report = review::inspect(state, bytes).await?;
    let mut tx = state.pool.begin().await?;
    lock_skill(&mut tx, &current.name).await?;
    require_latest(&mut tx, &current).await?;
    let changed: Option<Revision> = sqlx::query_as(
        "UPDATE skill_revisions SET review = $2 WHERE id = $1 AND review IS NULL RETURNING *",
    )
    .bind(id)
    .bind(report)
    .fetch_optional(&mut *tx)
    .await?;
    let current = if let Some(updated) = changed {
        audit(&mut tx, actor, "skill.review", &id.to_string()).await?;
        updated
    } else {
        sqlx::query_as("SELECT * FROM skill_revisions WHERE id = $1")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?
    };
    tx.commit().await?;
    Ok(current)
}

pub async fn publish(state: &AppState, actor: i32, id: Uuid, digest: &str) -> Result<()> {
    let revision = revision(state, id).await?;
    if revision.sha256 != digest {
        return Err(conflict("确认的包摘要与该草稿不一致"));
    }
    if revision.review.is_none() {
        return Err(conflict("请先完成该包的 AI 审核"));
    }
    let mut tx = state.pool.begin().await?;
    lock_skill(&mut tx, &revision.name).await?;
    let prior: Option<Uuid> = sqlx::query_scalar(
        "SELECT revision_id FROM skill_releases WHERE name = $1 AND version = $2",
    )
    .bind(&revision.name)
    .bind(&revision.version)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(prior) = prior {
        if prior != id {
            return Err(conflict("版本已发布"));
        }
        tx.commit().await?;
        return Ok(());
    }
    require_latest(&mut tx, &revision).await?;
    sqlx::query("INSERT INTO skill_releases (name, version, revision_id) VALUES ($1, $2, $3)")
        .bind(&revision.name)
        .bind(&revision.version)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    set_active(&mut tx, &revision.name, &revision.version).await?;
    sqlx::query(
        "UPDATE skills SET tags = skill_revisions.tags FROM skill_revisions
        WHERE skills.name = skill_revisions.name AND skill_revisions.id = $1
          AND cardinality(skill_revisions.tags) > 0",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    audit(
        &mut tx,
        actor,
        "skill.publish",
        &format!("{}/{} {digest}", revision.name, revision.version),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn activate(state: &AppState, actor: i32, name: &str, version: &str) -> Result<()> {
    validate(name, Some(version))?;
    let mut tx = state.pool.begin().await?;
    lock_skill(&mut tx, name).await?;
    let exists: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM skill_releases WHERE name = $1 AND version = $2)",
    )
    .bind(name)
    .bind(version)
    .fetch_one(&mut *tx)
    .await?;
    if !exists {
        return Err(Error::missing());
    }
    if set_active(&mut tx, name, version).await? {
        audit(
            &mut tx,
            actor,
            "skill.activate",
            &format!("{name}/{version}"),
        )
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

pub async fn download(
    state: &AppState,
    actor: i32,
    file: Uuid,
    digest: &str,
    subject: &str,
) -> Result<Vec<u8>> {
    let bytes = storage::load(state, file, digest).await?;
    let mut connection = state.pool.acquire().await?;
    audit(&mut connection, actor, "skill.download", subject).await?;
    Ok(bytes)
}

fn conflict(message: &str) -> Error {
    Error(StatusCode::CONFLICT, message.into())
}

async fn lock_skill(tx: &mut sqlx::PgConnection, name: &str) -> Result<()> {
    sqlx::query("SELECT name FROM skills WHERE name = $1 FOR UPDATE")
        .bind(name)
        .fetch_optional(tx)
        .await?
        .ok_or_else(Error::missing)?;
    Ok(())
}

async fn require_latest(tx: &mut sqlx::PgConnection, revision: &Revision) -> Result<()> {
    let latest: Uuid = sqlx::query_scalar("SELECT id FROM skill_revisions WHERE name = $1 AND version = $2 ORDER BY created_at DESC, id DESC LIMIT 1")
        .bind(&revision.name).bind(&revision.version).fetch_one(tx).await?;
    if latest != revision.id {
        return Err(conflict("该草稿已被更新，请审核并发布最新草稿"));
    }
    Ok(())
}

async fn set_active(tx: &mut sqlx::PgConnection, name: &str, version: &str) -> Result<bool> {
    Ok(sqlx::query("UPDATE skills SET active_version = $2 WHERE name = $1 AND active_version IS DISTINCT FROM $2")
        .bind(name).bind(version).execute(tx).await?.rows_affected() > 0)
}

async fn audit(tx: &mut sqlx::PgConnection, actor: i32, action: &str, subject: &str) -> Result<()> {
    sqlx::query("INSERT INTO skill_audit (id, actor_id, action, subject) VALUES ($1, $2, $3, $4)")
        .bind(Uuid::new_v4())
        .bind(actor)
        .bind(action)
        .bind(subject)
        .execute(tx)
        .await?;
    Ok(())
}
