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
    pub async fn upload_chunk(state: &AppState, req: ChunkUploadRequest) -> AppResult<ChunkUploadResponse> {
        let upload_dir = PathBuf::from(&state.config.export_dir)
            .join("uploads")
            .join(&req.upload_id);
        tokio::fs::create_dir_all(&upload_dir).await?;

        // 写入分片
        let chunk_path = upload_dir.join(format!("chunk_{}", req.chunk_index));
        let data = base64::engine::general_purpose::STANDARD
            .decode(&req.data)
            .map_err(|e| AppError::BadRequest(format!("invalid base64: {}", e)))?;
        let _ = &data; // 显式使用避免未使用警告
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

        // 根据类型执行导入
        let (affected_rows, error_log) = match req.import_kind.as_str() {
            "sql" => Self::import_sql(state, req.asset_id, &content).await,
            "csv" => Self::import_csv(state, req.asset_id, &content).await,
            _ => return Err(AppError::BadRequest(format!("unsupported import kind: {}", req.import_kind))),
        };

        let status = if error_log.is_none() { "success" } else { "failed" };

        // 记录审计日志（白皮书 2.4 节）
        let asset = AssetService::get(&state.admin_pool, req.asset_id).await.ok();
        if let Some(a) = &asset {
            let risk_level = if error_log.is_some() { "high" } else { "normal" };
            let _ = AuditService::log(
                &state.admin_pool,
                operator,
                ip,
                &a.project_name,
                &a.db_schema,
                "import",
                &format!("import {} (kind: {})", req.filename, req.import_kind),
                affected_rows,
                risk_level,
            ).await;
        }

        Ok(ImportJobResponse {
            id: chrono::Utc::now().timestamp(),
            status: status.into(),
            error_log,
            affected_rows,
        })
    }

    /// SQL 导入（事务保护：失败全量回滚）
    ///
    /// 落实白皮书 2.3 节：1000 行脚本第 999 行报错必须全量回滚
    async fn import_sql(state: &AppState, asset_id: i32, content: &str) -> (i64, Option<String>) {
        // 1. SQL 拦截：允许 DDL/DML 但拦截 DROP/TRUNCATE/ALTER
        if let Err(e) = SqlGuard::validate_import(content) {
            return (0, Some(format!("SQL blocked: {}", e)));
        }

        // 2. 连接业务库并开启事务
        let pool = match AssetService::connect_asset(state, asset_id).await {
            Ok(p) => p,
            Err(e) => return (0, Some(format!("connect failed: {}", e))),
        };

        let mut tx = match pool.begin().await {
            Ok(t) => t,
            Err(e) => return (0, Some(format!("begin tx failed: {}", e))),
        };

        // 3. 逐条执行（事务内）
        let dialect = sqlparser::dialect::PostgreSqlDialect {};
        let statements = match sqlparser::parser::Parser::parse_sql(&dialect, content) {
            Ok(s) => s,
            Err(e) => return (0, Some(format!("parse failed: {}", e))),
        };

        let mut affected = 0i64;
        for stmt in &statements {
            let sql = stmt.to_string();
            match sqlx::query(&sql).execute(&mut *tx).await {
                Ok(r) => affected += r.rows_affected() as i64,
                Err(e) => {
                    // 失败全量回滚
                    let _ = tx.rollback().await;
                    return (0, Some(format!("execute failed at statement [{}]: {}", sql, e)));
                }
            }
        }

        // 4. 全部成功，提交事务
        match tx.commit().await {
            Ok(_) => (affected, None),
            Err(e) => (0, Some(format!("commit failed: {}", e))),
        }
    }

    /// CSV 导入（TODO: 阶段二实现具体表映射）
    async fn import_csv(_state: &AppState, _asset_id: i32, _content: &str) -> (i64, Option<String>) {
        (0, Some("csv import not yet implemented".into()))
    }
}
