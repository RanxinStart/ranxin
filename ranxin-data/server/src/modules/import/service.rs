use std::path::{Path, PathBuf};
use base64::Engine;

use crate::error::{AppError, AppResult};
use crate::AppState;

use super::model::*;
use crate::modules::asset::service::AssetService;
use crate::modules::guard::SqlGuard;
use crate::modules::audit::service::AuditService;

/// 导入 Service
///
/// 落实白皮书 2.3 节「幂等性与事务保护网关」：
///   - 分片上传：支持断点续传，分片暂存临时目录
///   - 事务保护：SQL 导入全量在事务中执行，失败全量回滚
///   - 大文件分片：支持最大 500MB
pub struct ImportService;

impl ImportService {
    /// 接收分片
    ///
    /// 分片暂存至 {export_dir}/uploads/{upload_id}/chunk_{index}
    /// 全部分片接收完成后合并为完整文件
    pub async fn upload_chunk(
        state: &AppState,
        req: ChunkUploadRequest,
        operator: &str,
        ip: &str,
    ) -> AppResult<ChunkUploadResponse> {
        let upload_dir = PathBuf::from(&state.config.export_dir)
            .join("uploads")
            .join(&req.upload_id);
        tokio::fs::create_dir_all(&upload_dir).await?;

        // 写入分片
        let chunk_path = upload_dir.join(format!("chunk_{}", req.chunk_index));
        let data = base64::engine::general_purpose::STANDARD
            .decode(&req.data)
            .map_err(|e| AppError::BadRequest(format!("invalid base64: {}", e)))?;
        tokio::fs::write(&chunk_path, &data).await?;

        // 统计已接收分片数
        let mut read_dir = tokio::fs::read_dir(&upload_dir).await?;
        let mut received = 0;
        while let Some(entry) = read_dir.next_entry().await? {
            if entry.file_name().to_string_lossy().starts_with("chunk_") {
                received += 1;
            }
        }

        let complete = received >= req.total_chunks;
        if complete {
            // 合并分片为完整文件
            let final_path = upload_dir.join(&req.filename);
            Self::merge_chunks(&upload_dir, &final_path, req.total_chunks).await?;
        }

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            "db_admin",
            "db_admin",
            "import_upload_chunk",
            &format!("upload chunk {}/{} for upload_id={} filename={}",
                     req.chunk_index, req.total_chunks, req.upload_id, req.filename),
            data.len() as i64,
            "normal",
        ).await;

        Ok(ChunkUploadResponse {
            upload_id: req.upload_id,
            chunk_index: req.chunk_index,
            received,
            complete,
        })
    }

    /// 合并分片
    async fn merge_chunks(upload_dir: &Path, final_path: &Path, total_chunks: i32) -> AppResult<()> {
        use tokio::io::AsyncWriteExt;
        let mut file = tokio::fs::File::create(final_path).await?;
        for i in 0..total_chunks {
            let chunk_path = upload_dir.join(format!("chunk_{}", i));
            if let Ok(chunk_data) = tokio::fs::read(&chunk_path).await {
                file.write_all(&chunk_data).await?;
            }
        }
        file.flush().await?;
        Ok(())
    }

    /// 创建导入任务（事务保护执行）
    pub async fn create_import(
        state: &AppState,
        req: CreateImportRequest,
        operator: &str,
        ip: &str,
    ) -> AppResult<ImportJobResponse> {
        // 校验文件存在
        let upload_dir = PathBuf::from(&state.config.export_dir)
            .join("uploads")
            .join(&req.upload_id);
        let filepath = upload_dir.join(&req.filename);
        if !filepath.exists() {
            return Err(AppError::NotFound(format!("upload file not found: {}", req.filename)));
        }

        // 读取文件内容
        let content = tokio::fs::read_to_string(&filepath).await?;

        // 获取资产元信息并创建任务记录
        let asset = AssetService::get(&state.admin_pool, req.asset_id, operator).await?;
        let job_id: i64 = sqlx::query_scalar(
            r#"INSERT INTO admin_import_jobs
               (operator, target_project, target_db, import_kind, filename, status)
               VALUES ($1, $2, $3, $4, $5, 'running')
               RETURNING id"#,
        )
        .bind(operator)
        .bind(&asset.project_name)
        .bind(&asset.db_schema)
        .bind(&req.import_kind)
        .bind(&req.filename)
        .fetch_one(&state.admin_pool)
        .await?;

        // 根据类型执行导入
        let (affected_rows, error_log) = match req.import_kind.as_str() {
            "sql" => Self::import_sql(state, req.asset_id, &content).await,
            "csv" => Self::import_csv(state, req.asset_id, &content).await,
            _ => (0, Some(format!("unsupported import kind: {}", req.import_kind))),
        };

        let status = if error_log.is_none() { "success" } else { "failed" };
        let risk_level = if error_log.is_some() { "high" } else { "normal" };

        // 更新任务状态
        sqlx::query(
            r#"UPDATE admin_import_jobs
               SET status=$2, affected_rows=$3, error_log=$4, completed_at=NOW()
               WHERE id=$1"#,
        )
        .bind(job_id)
        .bind(status)
        .bind(affected_rows)
        .bind(error_log.as_deref())
        .execute(&state.admin_pool)
        .await?;

        // 记录审计日志（白皮书 2.4 节）
        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "import",
            &format!("import {} (kind: {})", req.filename, req.import_kind),
            affected_rows,
            risk_level,
        ).await;

        Ok(ImportJobResponse {
            id: job_id,
            status: status.into(),
            error_log,
            affected_rows,
        })
    }

    /// SQL 导入（事务保护：失败全量回滚）
    ///
    /// 落实白皮书 2.3 节：DML 在事务中执行，失败全量回滚；
    /// DDL（如 CREATE TABLE）在 PostgreSQL 中会引发隐式提交，故先单独执行，
    /// 失败即返回错误，DML 不再继续。
    async fn import_sql(state: &AppState, asset_id: i32, content: &str) -> (i64, Option<String>) {
        // 1. SQL 拦截：允许 DDL/DML 但拦截 DROP/TRUNCATE/ALTER
        if let Err(e) = SqlGuard::validate_import(content) {
            return (0, Some(format!("SQL blocked: {}", e)));
        }

        // 2. 解析语句并拆分为 DDL / DML
        let dialect = sqlparser::dialect::PostgreSqlDialect {};
        let statements = match sqlparser::parser::Parser::parse_sql(&dialect, content) {
            Ok(s) => s,
            Err(e) => return (0, Some(format!("parse failed: {}", e))),
        };

        let (ddls, dmls): (Vec<_>, Vec<_>) = statements
            .into_iter()
            .partition(|stmt| SqlGuard::is_ddl(stmt));

        // 3. 连接业务库
        let pool = match AssetService::connect_asset(state, asset_id).await {
            Ok(p) => p,
            Err(e) => return (0, Some(format!("connect failed: {}", e))),
        };

        // 4. 先执行 DDL（隐式提交，不能回滚）
        let mut affected = 0i64;
        for stmt in &ddls {
            let sql = stmt.to_string();
            match sqlx::query(&sql).execute(&pool).await {
                Ok(r) => affected += r.rows_affected() as i64,
                Err(e) => {
                    return (0, Some(format!("execute DDL failed at statement [{}]: {}", sql, e)));
                }
            }
        }

        // 5. 再执行 DML（事务保护，失败全量回滚）
        if !dmls.is_empty() {
            let mut tx = match pool.begin().await {
                Ok(t) => t,
                Err(e) => return (0, Some(format!("begin tx failed: {}", e))),
            };

            for stmt in &dmls {
                let sql = stmt.to_string();
                match sqlx::query(&sql).execute(&mut *tx).await {
                    Ok(r) => affected += r.rows_affected() as i64,
                    Err(e) => {
                        let _ = tx.rollback().await;
                        return (0, Some(format!("execute DML failed at statement [{}]: {}", sql, e)));
                    }
                }
            }

            if let Err(e) = tx.commit().await {
                return (0, Some(format!("commit failed: {}", e)));
            }
        }

        (affected, None)
    }

    /// CSV 导入（TODO: 阶段二实现具体表映射）
    async fn import_csv(_state: &AppState, _asset_id: i32, _content: &str) -> (i64, Option<String>) {
        (0, Some("csv import not yet implemented".into()))
    }

    /// 查询导入任务状态
    pub async fn get(state: &AppState, id: i64, operator: &str) -> AppResult<ImportJobResponse> {
        let row = sqlx::query_as::<_, ImportJobResponse>(
            r#"SELECT id, status, error_log, affected_rows
               FROM admin_import_jobs
               WHERE id = $1 AND operator = $2"#,
        )
        .bind(id)
        .bind(operator)
        .fetch_optional(&state.admin_pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("import job {} not found", id)))?;
        Ok(row)
    }
}
