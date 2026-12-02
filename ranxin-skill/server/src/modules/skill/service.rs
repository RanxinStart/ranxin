use super::{
    folder,
    model::{ArchivedSkill, Release, Revision, Uploaded},
    storage,
};
use crate::{
    error::{Error, Result},
    state::AppState,
};
use axum::http::StatusCode;
use ranxin_skill::package::{prepare_upload, sha256, valid_name, valid_version, Metadata};
use uuid::Uuid;

const RELEASE_FIELDS: &str =
    "SELECT r.name, r.version, v.description, v.file_id, v.sha256, s.tags, s.folder_id,
    r.published_at, COALESCE(s.active_version = r.version, false) AS active
    FROM skill_releases r JOIN skills s ON s.name = r.name
    JOIN skill_revisions v ON v.id = r.revision_id";

pub async fn catalog(
    state: &AppState,
    query: Option<&str>,
    tags: &[String],
    folder_id: Option<Uuid>,
) -> Result<Vec<Release>> {
    let query = query.unwrap_or("").trim();
    if query.len() > 256 {
        return Err(Error::bad("搜索词过长"));
    }
    Ok(sqlx::query_as(&format!("{RELEASE_FIELDS} WHERE s.archived_at IS NULL AND r.version = s.active_version
        AND (strpos(lower(r.name), lower($1)) > 0 OR strpos(lower(v.description), lower($1)) > 0 OR $1 = '')
        AND s.tags @> $2 AND ($3::uuid IS NULL OR s.folder_id = $3)
        ORDER BY r.name LIMIT 100"))
        .bind(query).bind(tags).bind(folder_id).fetch_all(&state.pool).await?)
}

pub async fn resolve(state: &AppState, name: &str, version: Option<&str>) -> Result<Release> {
    validate(name, version)?;
    sqlx::query_as(&format!(
        "{RELEASE_FIELDS} WHERE s.archived_at IS NULL AND r.name = $1 AND r.version = COALESCE($2, s.active_version)"
    ))
    .bind(name)
    .bind(version)
    .fetch_optional(&state.pool)
    .await?
    .ok_or_else(Error::missing)
}

pub async fn read_document(state: &AppState, release: &Release) -> Result<(String, Vec<String>)> {
    let _permit = state
        .package_jobs
        .clone()
        .try_acquire_owned()
        .map_err(|_| Error::unavailable("技能包处理繁忙"))?;
    let bytes = storage::load(state, release.file_id, &release.sha256).await?;
    tokio::task::spawn_blocking(move || {
        let mut package = ranxin_skill::package::read_package(&bytes)
            .map_err(|error| Error(StatusCode::UNPROCESSABLE_ENTITY, error))?;
        let document = package.files.remove("SKILL.md")
            .and_then(|bytes| String::from_utf8(bytes).ok())
            .ok_or_else(|| Error(StatusCode::UNPROCESSABLE_ENTITY, "无法读取 SKILL.md".into()))?;
        Ok((document, package.files.into_keys().collect()))
    })
    .await
    .map_err(|_| Error::unavailable("技能包处理失败"))?
}

pub async fn history(state: &AppState, name: &str) -> Result<Vec<Release>> {
    validate(name, None)?;
    Ok(sqlx::query_as(&format!(
        "{RELEASE_FIELDS} WHERE s.archived_at IS NULL AND r.name = $1 ORDER BY r.published_at DESC LIMIT 100"
    ))
    .bind(name)
    .fetch_all(&state.pool)
    .await?)
}

pub async fn revisions(state: &AppState, folder_id: Option<Uuid>) -> Result<Vec<Revision>> {
    Ok(sqlx::query_as(
        "SELECT * FROM (
            SELECT DISTINCT ON (draft.name, draft.version) draft.*
            FROM skill_revisions draft JOIN skills s ON s.name = draft.name
            WHERE s.archived_at IS NULL AND ($1::uuid IS NULL OR s.folder_id = $1) AND NOT EXISTS (
                SELECT 1 FROM skill_releases release
                WHERE release.name = draft.name AND release.version = draft.version
            )
            ORDER BY draft.name, draft.version, draft.created_at DESC, draft.id DESC
        ) latest ORDER BY created_at DESC, id DESC LIMIT 100",
    )
    .bind(folder_id)
    .fetch_all(&state.pool)
    .await?)
}

pub async fn revision(state: &AppState, id: Uuid) -> Result<Revision> {
    sqlx::query_as("SELECT r.* FROM skill_revisions r JOIN skills s ON s.name = r.name WHERE r.id = $1 AND s.archived_at IS NULL")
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

pub async fn archived(state: &AppState, folder_id: Option<Uuid>) -> Result<Vec<ArchivedSkill>> {
    Ok(sqlx::query_as(
        "SELECT name, active_version, archived_at FROM skills
         WHERE archived_at IS NOT NULL AND ($1::uuid IS NULL OR folder_id = $1)
         ORDER BY archived_at DESC, name",
    )
    .bind(folder_id)
    .fetch_all(&state.pool)
    .await?)
}

pub async fn set_archived(state: &AppState, actor: i32, name: &str, archived: bool) -> Result<()> {
    validate(name, None)?;
    let mut tx = state.pool.begin().await?;
    let current: bool =
        sqlx::query_scalar("SELECT archived_at IS NOT NULL FROM skills WHERE name = $1 FOR UPDATE")
            .bind(name)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(Error::missing)?;
    if current != archived {
        sqlx::query(
            "UPDATE skills SET archived_at = CASE WHEN $2 THEN now() ELSE NULL END WHERE name = $1",
        )
        .bind(name)
        .bind(archived)
        .execute(&mut *tx)
        .await?;
        audit(
            &mut tx,
            actor,
            if archived {
                "skill.archive"
            } else {
                "skill.restore"
            },
            name,
        )
        .await?;
    }
    tx.commit().await?;
    Ok(())
}

pub async fn inspect_upload(data: axum::body::Bytes) -> Result<(Metadata, usize, Vec<u8>, String)> {
    tokio::task::spawn_blocking(move || {
        let (info, file_count, package) = prepare_upload(&data).map_err(Error::bad)?;
        let digest = sha256(&package);
        Ok((info, file_count, package, digest))
    })
    .await
    .map_err(|_| Error::unavailable("技能包处理失败"))?
}

pub async fn upload(
    state: &AppState,
    actor: i32,
    version: String,
    tags: Vec<String>,
    destination: ranxin_skill::folders::Target,
    data: axum::body::Bytes,
) -> Result<Uploaded> {
    if !valid_version(&version) {
        return Err(Error::bad("版本需采用 1.2.3 格式"));
    }
    let (info, _, package, digest) = inspect_upload(data).await?;

    let file = storage::store(state, package, &digest).await?;
    let mut tx = state.pool.begin().await?;
    let folder_id = folder::resolve(&mut tx, destination).await?;
    sqlx::query("INSERT INTO skills (name, folder_id) VALUES ($1, $2) ON CONFLICT DO NOTHING")
        .bind(&info.name)
        .bind(folder_id)
        .execute(&mut *tx)
        .await?;
    lock_skill(&mut tx, &info.name).await?;
    let assigned: Uuid = sqlx::query_scalar("SELECT folder_id FROM skills WHERE name = $1")
        .bind(&info.name)
        .fetch_one(&mut *tx)
        .await?;
    if assigned != folder_id {
        return Err(conflict(
            "该技能名称已归属另一文件夹，请确认目标或使用带项目前缀的名称",
        ));
    }
    let existing: Option<Revision> = sqlx::query_as(
        "SELECT * FROM skill_revisions WHERE name = $1 AND version = $2 AND sha256 = $3",
    )
    .bind(&info.name)
    .bind(&version)
    .bind(&digest)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(existing) = existing.as_ref().filter(|existing| existing.tags == tags) {
        let published: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM skill_releases WHERE revision_id = $1)",
        )
        .bind(existing.id)
        .fetch_one(&mut *tx)
        .await?;
        tx.commit().await?;
        return Ok(Uploaded {
            draft: existing.clone(),
            folder_id,
            published,
        });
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
        return Ok(Uploaded {
            draft: revision,
            folder_id,
            published: false,
        });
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
    // Synchronize with settings updates so a completed disable takes effect for subsequent uploads.
    let (enabled, configured_by): (bool, Option<i32>) = sqlx::query_as(
        "SELECT auto_publish, updated_by FROM skill_publish_settings WHERE singleton FOR SHARE",
    )
    .fetch_one(&mut *tx)
    .await?;
    if enabled {
        let configured_by = configured_by.ok_or_else(|| Error::unavailable("自动发布配置无效"))?;
        release(&mut tx, &revision, actor, Some(configured_by)).await?;
    }
    tx.commit().await?;
    Ok(Uploaded {
        draft: revision,
        folder_id,
        published: enabled,
    })
}

pub async fn publish(state: &AppState, actor: i32, id: Uuid, digest: &str) -> Result<()> {
    let revision = revision(state, id).await?;
    if revision.sha256 != digest {
        return Err(conflict("确认的包摘要与该草稿不一致"));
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
    release(&mut tx, &revision, actor, None).await?;
    tx.commit().await?;
    Ok(())
}

pub async fn delete_draft(state: &AppState, actor: i32, id: Uuid) -> Result<()> {
    let revision = revision(state, id).await?;
    let mut tx = state.pool.begin().await?;
    lock_skill(&mut tx, &revision.name).await?;
    let released: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM skill_releases WHERE name = $1 AND version = $2)",
    )
    .bind(&revision.name)
    .bind(&revision.version)
    .fetch_one(&mut *tx)
    .await?;
    if released {
        return Err(conflict("已发布版本不能作为草稿删除"));
    }
    require_latest(&mut tx, &revision).await?;
    sqlx::query("DELETE FROM skill_revisions WHERE name = $1 AND version = $2")
        .bind(&revision.name)
        .bind(&revision.version)
        .execute(&mut *tx)
        .await?;
    audit(
        &mut tx,
        actor,
        "skill.draft.delete",
        &format!("{}/{} {id}", revision.name, revision.version),
    )
    .await?;
    tx.commit().await?;
    Ok(())
}

async fn release(
    tx: &mut sqlx::PgConnection,
    revision: &Revision,
    actor: i32,
    configured_by: Option<i32>,
) -> Result<()> {
    sqlx::query("INSERT INTO skill_releases (name, version, revision_id) VALUES ($1, $2, $3)")
        .bind(&revision.name)
        .bind(&revision.version)
        .bind(revision.id)
        .execute(&mut *tx)
        .await?;
    set_active(tx, &revision.name, &revision.version).await?;
    sqlx::query(
        "UPDATE skills SET tags = skill_revisions.tags FROM skill_revisions
        WHERE skills.name = skill_revisions.name AND skill_revisions.id = $1
          AND cardinality(skill_revisions.tags) > 0",
    )
    .bind(revision.id)
    .execute(&mut *tx)
    .await?;
    let mut subject = format!("{}/{} {}", revision.name, revision.version, revision.sha256);
    let action = if let Some(configured_by) = configured_by {
        subject.push_str(&format!(" configured_by={configured_by}"));
        "skill.auto_publish"
    } else {
        "skill.publish"
    };
    audit(tx, actor, action, &subject).await
}

pub async fn auto_publish_enabled(state: &AppState) -> Result<bool> {
    Ok(
        sqlx::query_scalar("SELECT auto_publish FROM skill_publish_settings WHERE singleton")
            .fetch_one(&state.pool)
            .await?,
    )
}

pub async fn set_auto_publish(state: &AppState, actor: i32, enabled: bool) -> Result<()> {
    let mut tx = state.pool.begin().await?;
    let changed = sqlx::query(
        "UPDATE skill_publish_settings SET auto_publish = $1, updated_by = $2
        WHERE singleton AND auto_publish IS DISTINCT FROM $1",
    )
    .bind(enabled)
    .bind(actor)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if changed > 0 {
        audit(
            &mut tx,
            actor,
            "skill.auto_publish.setting",
            if enabled { "enabled" } else { "disabled" },
        )
        .await?;
    }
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

pub async fn create_folder(
    state: &AppState,
    name: &str,
    description: &str,
    actor: i32,
) -> Result<(folder::Folder, bool)> {
    let name = ranxin_skill::folders::validate_project_name(name).map_err(Error::bad)?;
    let mut tx = state.pool.begin().await?;
    let description = ranxin_skill::folders::validate_description(description).map_err(Error::bad)?;
    let (folder, created) = folder::create(&mut tx, name, description).await?;
    if created {
        audit(&mut tx, actor, "folder.create", &folder.id.to_string()).await?;
    }
    tx.commit().await?;
    Ok((folder, created))
}

pub async fn move_skill(
    state: &AppState,
    actor: i32,
    name: &str,
    folder_id: Uuid,
    from_folder_id: Option<Uuid>,
) -> Result<bool> {
    validate(name, None)?;
    let mut tx = state.pool.begin().await?;
    sqlx::query_scalar::<_, Uuid>("SELECT id FROM skill_folders WHERE id = $1 FOR KEY SHARE")
        .bind(folder_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(Error::missing)?;
    lock_skill(&mut tx, name).await?;
    let current: Uuid = sqlx::query_scalar("SELECT folder_id FROM skills WHERE name = $1")
        .bind(name)
        .fetch_one(&mut *tx)
        .await?;
    if current == folder_id {
        tx.commit().await?;
        return Ok(false);
    }
    if from_folder_id.is_some_and(|expected| expected != current) {
        return Err(conflict("技能的原文件夹已变更，请重新查询"));
    }
    sqlx::query("UPDATE skills SET folder_id = $2 WHERE name = $1")
        .bind(name)
        .bind(folder_id)
        .execute(&mut *tx)
        .await?;
    audit(
        &mut tx,
        actor,
        "skill.move",
        &format!("{name}: {current} -> {folder_id}"),
    )
    .await?;
    tx.commit().await?;
    Ok(true)
}

pub async fn update_folder_description(
    state: &AppState,
    id: Uuid,
    description: &str,
    actor: i32,
) -> Result<folder::Folder> {
    let description = ranxin_skill::folders::validate_description(description).map_err(Error::bad)?;
    let mut tx = state.pool.begin().await?;
    let folder = sqlx::query_as(
        "UPDATE skill_folders SET description = $2 WHERE id = $1 RETURNING id, name, description",
    )
    .bind(id)
    .bind(description)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(Error::missing)?;
    audit(&mut tx, actor, "folder.description", &id.to_string()).await?;
    tx.commit().await?;
    Ok(folder)
}

pub async fn update_skill_tags(
    state: &AppState,
    name: &str,
    tags: &[String],
    actor: i32,
) -> Result<Vec<String>> {
    validate(name, None)?;
    let tags = ranxin_skill::tags::validate(tags, true).map_err(Error::bad)?;
    let mut tx = state.pool.begin().await?;
    lock_skill(&mut tx, name).await?;
    let result = sqlx::query(
        "UPDATE skills SET tags = $2 WHERE name = $1 AND active_version IS NOT NULL",
    )
    .bind(name)
    .bind(&tags)
    .execute(&mut *tx)
    .await?;
    if result.rows_affected() == 0 {
        return Err(conflict("技能尚未发布"));
    }
    audit(&mut tx, actor, "skill.tags", &format!("{name}: {}", tags.join(","))).await?;
    tx.commit().await?;
    Ok(tags)
}

pub async fn rename_folder(
    state: &AppState,
    id: Uuid,
    name: &str,
    actor: i32,
) -> Result<folder::Folder> {
    let name = ranxin_skill::folders::validate_project_name(name).map_err(Error::bad)?;
    let mut tx = state.pool.begin().await?;
    let mut folder = folder::lock_project(&mut tx, id).await?;
    if folder.name != name {
        sqlx::query("UPDATE skill_folders SET name = $2, name_key = $3 WHERE id = $1")
            .bind(id)
            .bind(name)
            .bind(name.to_lowercase())
            .execute(&mut *tx)
            .await
            .map_err(|error| match &error {
                sqlx::Error::Database(db) if db.is_unique_violation() => {
                    Error(StatusCode::CONFLICT, "同名文件夹已存在".into())
                }
                _ => Error::from(error),
            })?;
        audit(
            &mut tx,
            actor,
            "folder.rename",
            &format!("{id}: {} -> {name}", folder.name),
        )
        .await?;
        folder.name = name.to_owned();
    }
    tx.commit().await?;
    Ok(folder)
}

pub async fn delete_empty_folder(state: &AppState, id: Uuid, actor: i32) -> Result<()> {
    let mut tx = state.pool.begin().await?;
    folder::lock_project(&mut tx, id).await?;
    // Deleting the last draft can leave its name reserved without any package.
    // Clear only those reservations, within the same transaction as the folder.
    sqlx::query(
        "DELETE FROM skills s WHERE s.folder_id = $1
         AND s.archived_at IS NULL AND s.active_version IS NULL
         AND NOT EXISTS (SELECT 1 FROM skill_revisions r WHERE r.name = s.name)
         AND NOT EXISTS (SELECT 1 FROM skill_releases r WHERE r.name = s.name)",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    let occupied: bool =
        sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM skills WHERE folder_id = $1)")
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    if occupied {
        return Err(Error(
            StatusCode::CONFLICT,
            "文件夹仍有技能（包括草稿和归档）".into(),
        ));
    }
    sqlx::query("DELETE FROM skill_folders WHERE id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    audit(&mut tx, actor, "folder.delete", &id.to_string()).await?;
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
    let archived: bool =
        sqlx::query_scalar("SELECT archived_at IS NOT NULL FROM skills WHERE name = $1 FOR UPDATE")
            .bind(name)
            .fetch_optional(tx)
            .await?
            .ok_or_else(Error::missing)?;
    if archived {
        return Err(conflict("技能已归档，请先恢复"));
    }
    Ok(())
}

async fn require_latest(tx: &mut sqlx::PgConnection, revision: &Revision) -> Result<()> {
    let latest: Uuid = sqlx::query_scalar("SELECT id FROM skill_revisions WHERE name = $1 AND version = $2 ORDER BY created_at DESC, id DESC LIMIT 1")
        .bind(&revision.name).bind(&revision.version).fetch_optional(tx).await?.ok_or_else(Error::missing)?;
    if latest != revision.id {
        return Err(conflict("该草稿已被更新，请刷新后选择最新草稿"));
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
