use sha2::{Digest, Sha256};
use sqlx::PgPool;
use std::{io::ErrorKind, path::Path};
use subtle::ConstantTimeEq;
use tokio::{
    fs,
    io::{AsyncReadExt, AsyncWriteExt},
};
use uuid::Uuid;

use super::model::FileObject;
use crate::error::{AppError, AppResult};

pub const MAX_BYTES: usize = 16 * 1024 * 1024;

pub fn authorize(
    keys: &std::collections::HashMap<String, String>,
    project: &str,
    token: Option<&str>,
) -> AppResult<()> {
    let accepted = token
        .zip(keys.get(project))
        .is_some_and(|(provided, expected)| {
            expected.len() >= 32
                && bool::from(Sha256::digest(provided).ct_eq(&Sha256::digest(expected)))
        });
    if accepted {
        Ok(())
    } else {
        Err(AppError::Unauthorized("文件服务身份无效".into()))
    }
}

fn storage_error(error: std::io::Error) -> AppError {
    tracing::error!(kind = ?error.kind(), "file center storage operation failed");
    AppError::Internal("文件存储不可用".into())
}

pub async fn list(pool: &PgPool) -> AppResult<Vec<FileObject>> {
    Ok(
        sqlx::query_as("SELECT * FROM file_objects ORDER BY created_at DESC, id LIMIT 100")
            .fetch_all(pool)
            .await?,
    )
}

pub async fn upload(
    pool: &PgPool,
    root: &Path,
    project: &str,
    bytes: &[u8],
) -> AppResult<FileObject> {
    if bytes.is_empty() || bytes.len() > MAX_BYTES {
        return Err(AppError::BadRequest("文件大小超出允许范围".into()));
    }

    let digest = hex::encode(Sha256::digest(bytes));
    let destination = root.join(&digest);
    fs::create_dir_all(root).await.map_err(storage_error)?;
    let temp = root.join(format!(".{}.upload", Uuid::new_v4()));
    let result = async {
        let mut file = fs::OpenOptions::new()
            .create_new(true)
            .write(true)
            .open(&temp)
            .await?;
        file.write_all(bytes).await?;
        file.sync_all().await?;
        drop(file);
        match fs::hard_link(&temp, &destination).await {
            Err(error) if error.kind() == ErrorKind::AlreadyExists => Ok(()),
            result => result,
        }
    }
    .await;
    let _ = fs::remove_file(&temp).await;
    result.map_err(storage_error)?;

    let mut tx = pool.begin().await?;
    let new: Option<FileObject> = sqlx::query_as(
        "INSERT INTO file_objects (id, project, sha256, byte_size) VALUES ($1, $2, $3, $4)
         ON CONFLICT (project, sha256) DO NOTHING RETURNING *",
    )
    .bind(Uuid::new_v4())
    .bind(project)
    .bind(&digest)
    .bind(bytes.len() as i64)
    .fetch_optional(&mut *tx)
    .await?;
    let record = match new {
        Some(record) => {
            audit(&mut tx, "file.upload", project, record.id).await?;
            record
        }
        None => {
            sqlx::query_as("SELECT * FROM file_objects WHERE project = $1 AND sha256 = $2")
                .bind(project)
                .bind(&digest)
                .fetch_one(&mut *tx)
                .await?
        }
    };
    tx.commit().await?;
    Ok(record)
}

pub async fn download(pool: &PgPool, root: &Path, project: &str, id: Uuid) -> AppResult<Vec<u8>> {
    let record: FileObject =
        sqlx::query_as("SELECT * FROM file_objects WHERE project = $1 AND id = $2")
            .bind(project)
            .bind(id)
            .fetch_optional(pool)
            .await?
            .ok_or_else(|| AppError::NotFound("文件不存在".into()))?;
    let file = fs::File::open(root.join(&record.sha256))
        .await
        .map_err(storage_error)?;
    let mut bytes = Vec::new();
    file.take(MAX_BYTES as u64 + 1)
        .read_to_end(&mut bytes)
        .await
        .map_err(storage_error)?;
    if bytes.len() as i64 != record.byte_size
        || hex::encode(Sha256::digest(&bytes)) != record.sha256
    {
        return Err(AppError::Internal("文件完整性检查失败".into()));
    }
    let mut tx = pool.begin().await?;
    audit(&mut tx, "file.download", project, id).await?;
    tx.commit().await?;
    Ok(bytes)
}

async fn audit(
    tx: &mut sqlx::PgConnection,
    action: &str,
    project: &str,
    id: Uuid,
) -> AppResult<()> {
    sqlx::query(
        "INSERT INTO audit_logs (action, target_type, target_id, operator, success)
                 VALUES ($1, 'file_object', $2, $3, true)",
    )
    .bind(action)
    .bind(id.to_string())
    .bind(format!("service:{project}"))
    .execute(tx)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn credentials_are_bound_to_the_project() {
        let secret = "a".repeat(32);
        let keys = [("skill".into(), secret.clone())].into();
        assert!(authorize(&keys, "skill", Some(&secret)).is_ok());
        assert!(authorize(&keys, "tools", Some(&secret)).is_err());
        assert!(authorize(&keys, "skill", Some("wrong")).is_err());
        assert!(authorize(&keys, "skill", None).is_err());
    }
}
