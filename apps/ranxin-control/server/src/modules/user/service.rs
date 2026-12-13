use sqlx::PgPool;

use crate::{error::AppError, modules::auth::model::User};

use super::model::{CreateUserRequest, UpdateUserRequest};

/// 查询所有用户（按 id 升序）
pub async fn list_users(pool: &PgPool) -> Result<Vec<User>, AppError> {
    let users = sqlx::query_as::<_, User>("SELECT * FROM users ORDER BY id ASC")
        .fetch_all(pool)
        .await?;
    Ok(users)
}

/// 按 id 查询单个用户
pub async fn get_user(pool: &PgPool, id: i32) -> Result<User, AppError> {
    let user = sqlx::query_as::<_, User>("SELECT * FROM users WHERE id = $1")
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("用户 {} 不存在", id)))?;
    Ok(user)
}

/// 按用户名查询（用于唯一性校验）
#[allow(dead_code)]
pub async fn find_by_username(pool: &PgPool, username: &str) -> Result<Option<User>, AppError> {
    let user = sqlx::query_as::<_, User>("SELECT * FROM users WHERE username = $1")
        .bind(username)
        .fetch_optional(pool)
        .await?;
    Ok(user)
}

/// 创建用户（bcrypt 哈希密码）
pub async fn create_user(pool: &PgPool, req: CreateUserRequest) -> Result<User, AppError> {
    let password_hash = bcrypt::hash(&req.password, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt hash 失败: {}", e)))?;

    let user = sqlx::query_as::<_, User>(
        r#"
        INSERT INTO users (username, password_hash, role, is_active)
        VALUES ($1, $2, $3, $4)
        RETURNING *
        "#,
    )
    .bind(&req.username)
    .bind(&password_hash)
    .bind(&req.role)
    .bind(req.is_active)
    .fetch_one(pool)
    .await
    .map_err(|e| match e {
        sqlx::Error::Database(ref db_err) if db_err.is_unique_violation() => {
            AppError::Conflict(format!("用户名 {} 已存在", req.username))
        }
        other => AppError::Database(other),
    })?;

    Ok(user)
}

/// 更新用户角色/激活状态
pub async fn update_user(
    pool: &PgPool,
    id: i32,
    req: UpdateUserRequest,
) -> Result<User, AppError> {
    let user = sqlx::query_as::<_, User>(
        r#"
        UPDATE users
        SET role = COALESCE($2, role),
            is_active = COALESCE($3, is_active),
            updated_at = NOW()
        WHERE id = $1
        RETURNING *
        "#,
    )
    .bind(id)
    .bind(req.role)
    .bind(req.is_active)
    .fetch_one(pool)
    .await
    .map_err(|e| match e {
        sqlx::Error::RowNotFound => AppError::NotFound(format!("用户 {} 不存在", id)),
        other => AppError::Database(other),
    })?;

    Ok(user)
}

/// 修改密码（bcrypt 重新哈希）
pub async fn change_password(
    pool: &PgPool,
    id: i32,
    new_password: &str,
) -> Result<(), AppError> {
    let password_hash = bcrypt::hash(new_password, bcrypt::DEFAULT_COST)
        .map_err(|e| AppError::Internal(format!("bcrypt hash 失败: {}", e)))?;

    let result = sqlx::query(
        "UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1",
    )
    .bind(id)
    .bind(&password_hash)
    .execute(pool)
    .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("用户 {} 不存在", id)));
    }
    Ok(())
}

/// 删除用户
pub async fn delete_user(pool: &PgPool, id: i32) -> Result<(), AppError> {
    let result = sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(id)
        .execute(pool)
        .await?;

    if result.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("用户 {} 不存在", id)));
    }
    Ok(())
}
