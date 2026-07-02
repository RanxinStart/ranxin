use sqlx::{PgPool, postgres::PgPoolOptions, Row};
use std::time::Duration;

use crate::error::{AppError, AppResult};
use crate::crypto;
use crate::AppState;
use crate::modules::audit::service::AuditService;

use super::model::*;

/// 资产 Service
///
/// 负责 admin_db_assets 表的 CRUD 与凭证加密。
/// 业务库连接按需建立（见 connect_asset）。
pub struct AssetService;

impl AssetService {
    /// 列出所有资产
    pub async fn list(pool: &PgPool, _operator: &str) -> AppResult<Vec<AssetResponse>> {
        let rows = sqlx::query_as::<_, AssetResponse>(
            r#"SELECT id, project_name, db_host, db_port, db_schema, db_user,
                      db_kind, description, created_at
               FROM admin_db_assets ORDER BY project_name, db_schema"#,
        )
        .fetch_all(pool)
        .await?;
        Ok(rows)
    }

    /// 获取单个资产
    pub async fn get(pool: &PgPool, id: i32, _operator: &str) -> AppResult<AssetResponse> {
        let row = sqlx::query_as::<_, AssetResponse>(
            r#"SELECT id, project_name, db_host, db_port, db_schema, db_user,
                      db_kind, description, created_at
               FROM admin_db_assets WHERE id = $1"#,
        )
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("asset {} not found", id)))?;
        Ok(row)
    }

    /// 创建资产（密码 AES 加密存储）
    pub async fn create(
        state: &AppState,
        req: CreateAssetRequest,
        operator: &str,
        ip: &str,
    ) -> AppResult<i32> {
        let encrypted_pwd = crypto::encrypt(&req.db_password, &state.config.aes_key)?;
        let id: i32 = sqlx::query_scalar(
            r#"INSERT INTO admin_db_assets
               (project_name, db_host, db_port, db_schema, db_user, db_password, db_kind, description)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
               RETURNING id"#,
        )
        .bind(&req.project_name)
        .bind(&req.db_host)
        .bind(req.db_port)
        .bind(&req.db_schema)
        .bind(&req.db_user)
        .bind(&encrypted_pwd)
        .bind(req.db_kind.as_deref().unwrap_or("postgres"))
        .bind(req.description.as_deref())
        .fetch_one(&state.admin_pool)
        .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &req.project_name,
            &req.db_schema,
            "asset_create",
            &format!("create asset id={} host={}:{}", id, req.db_host, req.db_port),
            1,
            "normal",
        ).await;

        Ok(id)
    }

    /// 更新资产
    pub async fn update(
        state: &AppState,
        id: i32,
        req: UpdateAssetRequest,
        operator: &str,
        ip: &str,
    ) -> AppResult<()> {
        let asset = Self::get(&state.admin_pool, id, operator).await?;
        let encrypted_pwd = match req.db_password {
            Some(p) => Some(crypto::encrypt(&p, &state.config.aes_key)?),
            None => None,
        };
        sqlx::query(
            r#"UPDATE admin_db_assets SET
                  project_name = COALESCE($2, project_name),
                  db_host = COALESCE($3, db_host),
                  db_port = COALESCE($4, db_port),
                  db_schema = COALESCE($5, db_schema),
                  db_user = COALESCE($6, db_user),
                  db_password = COALESCE($7, db_password),
                  description = COALESCE($8, description),
                  updated_at = NOW()
               WHERE id = $1"#,
        )
        .bind(id)
        .bind(req.project_name.as_deref())
        .bind(req.db_host.as_deref())
        .bind(req.db_port)
        .bind(req.db_schema.as_deref())
        .bind(req.db_user.as_deref())
        .bind(encrypted_pwd)
        .bind(req.description.as_deref())
        .execute(&state.admin_pool)
        .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "asset_update",
            &format!("update asset id={}", id),
            1,
            "normal",
        ).await;

        Ok(())
    }

    /// 删除资产
    pub async fn delete(
        state: &AppState,
        id: i32,
        operator: &str,
        ip: &str,
    ) -> AppResult<()> {
        let asset = Self::get(&state.admin_pool, id, operator).await?;
        sqlx::query("DELETE FROM admin_db_assets WHERE id = $1")
            .bind(id)
            .execute(&state.admin_pool)
            .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "asset_delete",
            &format!("delete asset id={}", id),
            1,
            "normal",
        ).await;

        Ok(())
    }

    /// 解密凭证并构造业务库连接串
    pub async fn get_connection_url(pool: &PgPool, id: i32, aes_key: &str) -> AppResult<String> {
        let row = sqlx::query(
            r#"SELECT db_host, db_port, db_schema, db_user, db_password
               FROM admin_db_assets WHERE id = $1"#,
        )
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("asset {} not found", id)))?;
        let db_host: String = row.try_get("db_host")?;
        let db_port: i32 = row.try_get("db_port")?;
        let db_schema: String = row.try_get("db_schema")?;
        let db_user: String = row.try_get("db_user")?;
        let db_password: String = row.try_get("db_password")?;
        let password = crypto::decrypt(&db_password, aes_key)?;
        Ok(format!(
            "postgres://{}:{}@{}:{}/{}",
            db_user, password, db_host, db_port, db_schema
        ))
    }

    /// 按需建立业务库连接池
    ///
    /// 每次请求新建临时池，避免长期持有业务库连接。
    /// 业务库连接失败时返回明确错误。
    pub async fn connect_asset(state: &AppState, id: i32) -> AppResult<sqlx::PgPool> {
        let url = Self::get_connection_url(&state.admin_pool, id, &state.config.aes_key).await?;
        Self::connect_by_url(&url, id).await
    }

    /// 通过连接串建立业务库连接池
    ///
    /// 供后台异步任务（如导出）使用，无需完整 AppState。
    pub async fn connect_by_url(url: &str, asset_id: i32) -> AppResult<sqlx::PgPool> {
        let pool = PgPoolOptions::new()
            .max_connections(2)
            .acquire_timeout(Duration::from_secs(3))
            .connect(url)
            .await
            .map_err(|e| AppError::Internal(format!("connect asset {} failed: {}", asset_id, e)))?;
        Ok(pool)
    }

    /// 解密凭证并返回连接串（供后台任务使用，无需 AppState）
    pub async fn get_connection_url_with(pool: &sqlx::PgPool, id: i32, aes_key: &str) -> AppResult<String> {
        Self::get_connection_url(pool, id, aes_key).await
    }

    /// 列出业务库的表
    pub async fn list_tables(
        state: &AppState,
        id: i32,
        operator: &str,
        ip: &str,
    ) -> AppResult<Vec<TableInfo>> {
        let asset = Self::get(&state.admin_pool, id, operator).await?;
        let pool = Self::connect_asset(state, id).await?;
        let rows = sqlx::query_as::<_, TableInfo>(
            r#"SELECT
                  table_name as name,
                  obj_description(c.oid) as comment,
                  NULL::bigint as row_count
               FROM information_schema.tables t
               LEFT JOIN pg_class c ON c.relname = t.table_name
               WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
               ORDER BY table_name"#,
        )
        .fetch_all(&pool)
        .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "asset_list_tables",
            &format!("list tables for asset id={}", id),
            rows.len() as i64,
            "normal",
        ).await;

        Ok(rows)
    }

    /// 获取表结构
    pub async fn get_table_schema(
        state: &AppState,
        id: i32,
        table: &str,
        operator: &str,
        ip: &str,
    ) -> AppResult<Vec<ColumnInfo>> {
        let asset = Self::get(&state.admin_pool, id, operator).await?;
        let pool = Self::connect_asset(state, id).await?;
        // 表名需校验防注入（仅允许字母数字下划线）
        if !table.chars().all(|c| c.is_alphanumeric() || c == '_') {
            return Err(AppError::BadRequest("invalid table name".into()));
        }
        let rows = sqlx::query_as::<_, ColumnInfo>(
            r#"SELECT
                  column_name as name,
                  data_type as data_type,
                  (is_nullable = 'YES') as is_nullable,
                  column_default as default,
                  col_description((table_schema||'.'||table_name)::regclass, ordinal_position) as comment
               FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = $1
               ORDER BY ordinal_position"#,
        )
        .bind(table)
        .fetch_all(&pool)
        .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "asset_table_schema",
            &format!("get schema for asset id={} table={}", id, table),
            rows.len() as i64,
            "normal",
        ).await;

        Ok(rows)
    }

    /// 分页获取表数据
    pub async fn get_table_data(
        state: &AppState,
        id: i32,
        table: &str,
        query: TableDataQuery,
        operator: &str,
        ip: &str,
    ) -> AppResult<TableDataResponse> {
        let asset = Self::get(&state.admin_pool, id, operator).await?;
        let pool = Self::connect_asset(state, id).await?;
        if !table.chars().all(|c| c.is_alphanumeric() || c == '_') {
            return Err(AppError::BadRequest("invalid table name".into()));
        }
        let page = query.page.unwrap_or(1).max(1);
        let page_size = query.page_size.unwrap_or(20).clamp(1, 100);
        let offset = (page - 1) * page_size;

        // 排序字段校验（防注入）
        let order_clause = match &query.order_by {
            Some(col) if col.chars().all(|c| c.is_alphanumeric() || c == '_') => {
                let dir = query.order_dir.as_deref().unwrap_or("ASC");
                let dir = if dir.eq_ignore_ascii_case("DESC") { "DESC" } else { "ASC" };
                format!("ORDER BY \"{}\" {}", col, dir)
            }
            _ => String::new(),
        };

        let total: i64 = sqlx::query_scalar(&format!("SELECT COUNT(*) FROM \"{}\"", table))
            .fetch_one(&pool)
            .await?;

        let sql = format!(
            "SELECT row_to_json(t) FROM (SELECT * FROM \"{}\" {} LIMIT $1 OFFSET $2) t",
            table, order_clause
        );
        let rows: Vec<(serde_json::Value,)> = sqlx::query_as(&sql)
            .bind(page_size)
            .bind(offset)
            .fetch_all(&pool)
            .await?;

        let data_rows: Vec<serde_json::Value> = rows.into_iter().map(|(j,)| j).collect();
        let columns = if data_rows.is_empty() {
            Vec::new()
        } else {
            data_rows[0].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default()
        };

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "asset_table_data",
            &format!("query table data asset id={} table={} page={} page_size={}", id, table, page, page_size),
            data_rows.len() as i64,
            "normal",
        ).await;

        Ok(TableDataResponse {
            columns,
            rows: data_rows,
            total,
            page,
            page_size,
        })
    }
}
