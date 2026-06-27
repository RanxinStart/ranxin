use std::path::PathBuf;

use sqlx::{Column, Row};

use crate::error::{AppError, AppResult};
use crate::AppState;

use super::model::*;
use crate::modules::asset::service::AssetService;
use crate::modules::guard::SqlGuard;
use crate::modules::audit::service::AuditService;

/// 导出 Service
///
/// 落实白皮书 2.2 节「海量数据异步网关」与 3.1 节「Anti-OOM」：
///   - 异步任务制：创建任务立即返回，后台 tokio::spawn 执行
///   - 流式写入：CSV 使用 csv crate 流式写入，避免全量 Load 内存
///   - 敏感字段脱敏：TODO 阶段二实现
pub struct ExportService;

impl ExportService {
    /// 创建导出任务（立即返回，后台异步执行）
    pub async fn create(state: &AppState, req: CreateExportRequest, operator: &str) -> AppResult<i64> {
        // 校验 SQL 源（如果是 query 类型）
        if let ExportSource::Query { sql } = &req.source {
            SqlGuard::validate_readonly(sql)?;
        }

        // 获取资产元信息
        let asset = AssetService::get(&state.admin_pool, req.asset_id).await?;

        // 插入任务记录
        let id: i64 = sqlx::query_scalar(
            r#"INSERT INTO admin_export_jobs
               (task_name, operator, target_project, target_db, export_kind, status)
               VALUES ($1, $2, $3, $4, $5, 'running')
               RETURNING id"#,
        )
        .bind(&req.task_name)
        .bind(operator)
        .bind(&asset.project_name)
        .bind(&asset.db_schema)
        .bind(&req.export_kind)
        .fetch_one(&state.admin_pool)
        .await?;

        // 后台异步执行
        let admin_pool = state.admin_pool.clone();
        let export_dir = state.config.export_dir.clone();
        let aes_key = state.config.aes_key.clone();
        let asset_id = req.asset_id;
        let source = req.source;
        let export_kind = req.export_kind.clone();
        let project_name = asset.project_name.clone();
        let target_db = asset.db_schema.clone();
        let operator_owned = operator.to_string();

        // 记录审计日志：创建导出任务（白皮书 2.4 节）
        let _ = AuditService::log(
            &state.admin_pool,
            &operator_owned,
            "unknown",
            &project_name,
            &target_db,
            "export",
            &format!("create export task: {} (kind: {})", req.task_name, export_kind),
            0,
            "normal",
        ).await;

        tokio::spawn(async move {
            let result = Self::run_export(&admin_pool, &aes_key, &export_dir, asset_id, source, &export_kind).await;
            // 更新任务状态
            let _ = Self::update_job_status(&admin_pool, id, result).await;
        });

        Ok(id)
    }

    /// 流式执行导出（Anti-OOM：分批读取 + 流式写入文件）
    async fn run_export(
        admin_pool: &sqlx::PgPool,
        aes_key: &str,
        export_dir: &str,
        asset_id: i32,
        source: ExportSource,
        export_kind: &str,
    ) -> Result<(PathBuf, u64), String> {
        // 通过 admin_pool 解密凭证并连接业务库（无需完整 AppState）
        let url = AssetService::get_connection_url_with(admin_pool, asset_id, aes_key)
            .await
            .map_err(|e| e.to_string())?;
        let pool = AssetService::connect_by_url(&url, asset_id)
            .await
            .map_err(|e| e.to_string())?;

        // 生成导出文件路径
        let filename = format!("export_{}_{}.{}", asset_id, chrono::Utc::now().timestamp(), export_kind);
        let filepath = PathBuf::from(export_dir).join(filename);

        // 根据导出类型流式写入
        match export_kind {
            "csv" => Self::export_csv(&pool, &source, &filepath).await?,
            "sql" => Self::export_sql(&pool, &source, &filepath).await?,
            "xlsx" => return Err("xlsx export not yet implemented".into()),
            _ => return Err(format!("unsupported export kind: {}", export_kind)),
        }

        let file_size = std::fs::metadata(&filepath).map_err(|e| e.to_string())?.len();
        Ok((filepath, file_size))
    }

    /// CSV 流式导出
    async fn export_csv(pool: &sqlx::PgPool, source: &ExportSource, filepath: &PathBuf) -> Result<(), String> {
        use futures::TryStreamExt;
        use std::io::Write;

        let sql = match source {
            ExportSource::Table { name } => {
                if !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    return Err("invalid table name".into());
                }
                format!("SELECT * FROM \"{}\"", name)
            }
            ExportSource::Query { sql } => sql.clone(),
            ExportSource::Schema => return Err("schema export not yet implemented for csv".into()),
        };

        let mut file = std::fs::File::create(filepath).map_err(|e| e.to_string())?;
        let mut stream = sqlx::query(&sql).fetch(pool);

        let mut header_written = false;
        while let Some(row) = stream.try_next().await.map_err(|e| e.to_string())? {
            if !header_written {
                let cols: Vec<String> = (0..row.len()).map(|i| {
                    row.columns().get(i).map(|c| c.name().to_string()).unwrap_or_default()
                }).collect();
                writeln!(file, "{}", cols.join(",")).map_err(|e| e.to_string())?;
                header_written = true;
            }
            let vals: Vec<String> = (0..row.len()).map(|i| {
                row.try_get::<Option<String>, _>(i).ok().flatten().unwrap_or_default()
            }).collect();
            writeln!(file, "{}", vals.join(",")).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    /// SQL 脚本导出（结构与数据）
    async fn export_sql(pool: &sqlx::PgPool, source: &ExportSource, filepath: &PathBuf) -> Result<(), String> {
        use std::io::Write;
        let mut file = std::fs::File::create(filepath).map_err(|e| e.to_string())?;
        writeln!(file, "-- Ranxin DB-Admin Export").map_err(|e| e.to_string())?;
        writeln!(file, "-- Generated at: {}", chrono::Utc::now()).map_err(|e| e.to_string())?;
        // TODO: 阶段二实现完整的 schema + data 导出
        writeln!(file, "-- TODO: full SQL export not yet implemented").map_err(|e| e.to_string())?;
        Ok(())
    }

    /// 更新任务状态
    async fn update_job_status(pool: &sqlx::PgPool, id: i64, result: Result<(PathBuf, u64), String>) -> Result<(), String> {
        match result {
            Ok((path, size)) => {
                sqlx::query(
                    r#"UPDATE admin_export_jobs SET status='success', file_path=$2, file_size=$3, completed_at=NOW() WHERE id=$1"#,
                )
                .bind(id)
                .bind(path.to_string_lossy().to_string())
                .bind(size as i64)
                .execute(pool)
                .await
                .map_err(|e| e.to_string())?;
            }
            Err(e) => {
                sqlx::query(
                    r#"UPDATE admin_export_jobs SET status='failed', error_log=$2, completed_at=NOW() WHERE id=$1"#,
                )
                .bind(id)
                .bind(e)
                .execute(pool)
                .await
                .map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    /// 列出导出任务
    pub async fn list(state: &AppState) -> AppResult<Vec<ExportJobResponse>> {
        let rows = sqlx::query_as::<_, ExportJobResponse>(
            r#"SELECT id, task_name, operator, target_project, target_db,
                      export_kind, status, file_path, file_size, error_log,
                      created_at, completed_at
               FROM admin_export_jobs ORDER BY created_at DESC LIMIT 100"#,
        )
        .fetch_all(&state.admin_pool)
        .await?;
        Ok(rows)
    }

    /// 获取单个任务
    pub async fn get(state: &AppState, id: i64) -> AppResult<ExportJobResponse> {
        let row = sqlx::query_as::<_, ExportJobResponse>(
            r#"SELECT id, task_name, operator, target_project, target_db,
                      export_kind, status, file_path, file_size, error_log,
                      created_at, completed_at
               FROM admin_export_jobs WHERE id = $1"#,
        )
        .bind(id)
        .fetch_optional(&state.admin_pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("export job {} not found", id)))?;
        Ok(row)
    }
}
