use sqlx::PgPool;

use crate::error::AppResult;

use super::model::{LoginLog, LoginLogQuery};

/// 查询登录日志列表（带分页与可选过滤）
pub async fn list_logs(pool: &PgPool, q: &LoginLogQuery) -> AppResult<(Vec<LoginLog>, i64)> {
    let page = q.page.max(1);
    let size = q.size.clamp(1, 200);
    let offset = (page - 1) * size;

    // 动态构建查询：使用 sqlx::QueryBuilder 避免 SQL 注入
    let mut count_builder = sqlx::QueryBuilder::<sqlx::Postgres>::new(
        "SELECT COUNT(*) FROM login_logs WHERE 1=1",
    );
    let mut list_builder = sqlx::QueryBuilder::<sqlx::Postgres>::new(
        "SELECT * FROM login_logs WHERE 1=1",
    );

    if let Some(uid) = q.user_id {
        count_builder.push(" AND user_id = ").push_bind(uid);
        list_builder.push(" AND user_id = ").push_bind(uid);
    }

    if let Some(success) = q.success {
        count_builder.push(" AND success = ").push_bind(success);
        list_builder.push(" AND success = ").push_bind(success);
    }

    list_builder
        .push(" ORDER BY created_at DESC LIMIT ")
        .push_bind(size)
        .push(" OFFSET ")
        .push_bind(offset);

    let total: (i64,) = count_builder.build_query_as().fetch_one(pool).await?;
    let items: Vec<LoginLog> = list_builder.build_query_as().fetch_all(pool).await?;

    Ok((items, total.0))
}
