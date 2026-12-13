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
    pub async fn create(state: &AppState, req: CreateExportRequest, operator: &str, ip: &str) -> AppResult<i64> {
        // 校验 SQL 源（如果是 query 类型）
        if let ExportSource::Query { sql } = &req.source {
            SqlGuard::validate_readonly(sql)?;
        }

        // 获取资产元信息
        let asset = AssetService::get(&state.admin_pool, req.asset_id, operator).await?;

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
            ip,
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

    /// CSV 流式导出（使用 csv crate，自动处理引号转义）
    ///
    /// 修复历史 bug：
    ///   1. 非字符串列全是空值：改为按 sqlx 列类型取值
    ///   2. 数据含逗号/换行/引号破坏格式：csv crate 自动转义
    async fn export_csv(pool: &sqlx::PgPool, source: &ExportSource, filepath: &PathBuf) -> Result<(), String> {
        use futures::TryStreamExt;

        let sql = match source {
            ExportSource::Table { name } => {
                if !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    return Err("invalid table name".into());
                }
                format!("SELECT * FROM \"{}\"", name)
            }
            ExportSource::Query { sql } => sql.clone(),
            ExportSource::Database => return Err("CSV export does not support database source; use sql".into()),
        };

        let file = std::fs::File::create(filepath).map_err(|e| e.to_string())?;
        let file = std::io::BufWriter::new(file);
        let mut writer = csv::Writer::from_writer(file);

        let mut stream = sqlx::query(&sql).fetch(pool);

        let mut header_written = false;
        while let Some(row) = stream.try_next().await.map_err(|e| e.to_string())? {
            if !header_written {
                let header: Vec<String> = (0..row.len()).map(|i| {
                    row.columns().get(i).map(|c| c.name().to_string()).unwrap_or_default()
                }).collect();
                writer.write_record(&header).map_err(|e| e.to_string())?;
                header_written = true;
            }
            let vals: Vec<String> = (0..row.len()).map(|i| cell_to_string(&row, i)).collect();
            writer.write_record(&vals).map_err(|e| e.to_string())?;
        }
        writer.flush().map_err(|e| e.to_string())?;
        Ok(())
    }

    /// SQL 脚本导出（CREATE TABLE 结构 + INSERT INTO 数据）
    ///
    /// - Database：整库备份（所有表，适合小数据量备份）
    /// - Table：单表导出
    /// - Query：不支持（走 CSV 更合适）
    async fn export_sql(pool: &sqlx::PgPool, source: &ExportSource, filepath: &PathBuf) -> Result<(), String> {
        use std::io::Write;

        let mut file = std::io::BufWriter::new(
            std::fs::File::create(filepath).map_err(|e| e.to_string())?
        );

        writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
        writeln!(file, "-- Ranxin DB-Admin Export").map_err(|e| e.to_string())?;
        writeln!(file, "-- Generated at: {}", chrono::Utc::now()).map_err(|e| e.to_string())?;
        writeln!(file, "-- WARNING: This file contains DROP TABLE IF EXISTS statements.").map_err(|e| e.to_string())?;
        writeln!(file, "--          Review before executing on a non-empty database.").map_err(|e| e.to_string())?;
        writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
        writeln!(file).map_err(|e| e.to_string())?;

        match source {
            ExportSource::Database => {
                writeln!(file, "-- Source: full database backup").map_err(|e| e.to_string())?;
                writeln!(file).map_err(|e| e.to_string())?;

                // 列出 public schema 下所有表
                let tables: Vec<String> = sqlx::query_scalar(
                    r#"SELECT table_name FROM information_schema.tables
                       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                       ORDER BY table_name"#,
                )
                .fetch_all(pool)
                .await
                .map_err(|e| e.to_string())?;

                writeln!(file, "-- Total {} tables", tables.len()).map_err(|e| e.to_string())?;
                writeln!(file).map_err(|e| e.to_string())?;

                // 为避免外键约束冲突，先统一输出所有 DROP + CREATE，再统一输出所有 INSERT
                // 1. 结构区
                writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
                writeln!(file, "-- SCHEMA (structure)").map_err(|e| e.to_string())?;
                writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
                for t in &tables {
                    Self::write_table_ddl(pool, &mut file, t).await?;
                }

                // 2. 数据区
                writeln!(file).map_err(|e| e.to_string())?;
                writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
                writeln!(file, "-- DATA").map_err(|e| e.to_string())?;
                writeln!(file, "-- ============================================================").map_err(|e| e.to_string())?;
                let mut total_rows: u64 = 0;
                for t in &tables {
                    let n = Self::write_table_data(pool, &mut file, t).await?;
                    total_rows += n;
                }
                writeln!(file).map_err(|e| e.to_string())?;
                writeln!(file, "-- Backup complete: {} tables, {} rows total", tables.len(), total_rows).map_err(|e| e.to_string())?;
            }
            ExportSource::Table { name } => {
                if !name.chars().all(|c| c.is_alphanumeric() || c == '_') {
                    return Err("invalid table name".into());
                }
                writeln!(file, "-- Source table: {}", name).map_err(|e| e.to_string())?;
                writeln!(file).map_err(|e| e.to_string())?;
                Self::write_table_ddl(pool, &mut file, name).await?;
                let n = Self::write_table_data(pool, &mut file, name).await?;
                writeln!(file).map_err(|e| e.to_string())?;
                if n > 0 {
                    writeln!(file, "-- Total {} rows inserted", n).map_err(|e| e.to_string())?;
                } else {
                    writeln!(file, "-- (table is empty, no data rows)").map_err(|e| e.to_string())?;
                }
            }
            ExportSource::Query { .. } => return Err("SQL export does not support query source; use csv".into()),
        }

        file.flush().map_err(|e| e.to_string())?;
        Ok(())
    }

    /// 写入单张表的 DDL（DROP + CREATE TABLE）
    async fn write_table_ddl<W: std::io::Write>(
        pool: &sqlx::PgPool,
        file: &mut W,
        table: &str,
    ) -> Result<(), String> {
        let schema_rows = sqlx::query(
            r#"SELECT column_name, data_type, character_maximum_length, numeric_precision, numeric_scale,
                      is_nullable, column_default
               FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = $1
               ORDER BY ordinal_position"#,
        )
        .bind(table)
        .fetch_all(pool)
        .await
        .map_err(|e| e.to_string())?;

        writeln!(file, "-- Table: {}", table).map_err(|e| e.to_string())?;
        writeln!(file, "DROP TABLE IF EXISTS \"{}\";", table).map_err(|e| e.to_string())?;
        writeln!(file, "CREATE TABLE \"{}\" (", table).map_err(|e| e.to_string())?;

        let col_lines: Vec<String> = schema_rows.iter().map(|row| {
            let col_name: String = row.try_get("column_name").unwrap_or_default();
            let data_type: String = row.try_get("data_type").unwrap_or_default();
            let char_len: Option<i32> = row.try_get("character_maximum_length").ok().flatten();
            let num_prec: Option<i64> = row.try_get("numeric_precision").ok().flatten();
            let num_scale: Option<i64> = row.try_get("numeric_scale").ok().flatten();
            let is_nullable: String = row.try_get("is_nullable").unwrap_or_default();
            let col_default: Option<String> = row.try_get("column_default").ok().flatten();

            let type_decl = format_pg_type(&data_type, char_len, num_prec, num_scale);
            let mut line = format!("    \"{}\" {}", col_name, type_decl);
            if is_nullable == "NO" {
                line.push_str(" NOT NULL");
            }
            if let Some(d) = col_default {
                line.push_str(&format!(" DEFAULT {}", d));
            }
            line
        }).collect();

        writeln!(file, "{}", col_lines.join(",\n")).map_err(|e| e.to_string())?;
        writeln!(file, ");").map_err(|e| e.to_string())?;
        writeln!(file).map_err(|e| e.to_string())?;
        Ok(())
    }

    /// 写入单张表的数据（INSERT INTO），返回插入行数
    async fn write_table_data<W: std::io::Write>(
        pool: &sqlx::PgPool,
        file: &mut W,
        table: &str,
    ) -> Result<u64, String> {
        use futures::TryStreamExt;

        // 从 information_schema 拿列名顺序
        let col_names: Vec<String> = sqlx::query_scalar(
            r#"SELECT column_name FROM information_schema.columns
               WHERE table_schema = 'public' AND table_name = $1
               ORDER BY ordinal_position"#,
        )
        .bind(table)
        .fetch_all(pool)
        .await
        .map_err(|e| e.to_string())?;

        if col_names.is_empty() {
            return Ok(0); // 无列信息，跳过
        }

        let col_list = col_names.iter().map(|c| format!("\"{}\"", c)).collect::<Vec<_>>().join(", ");
        let insert_prefix = format!("INSERT INTO \"{}\" ({}) VALUES", table, col_list);

        writeln!(file, "-- Data for table: {}", table).map_err(|e| e.to_string())?;

        let select_sql = format!("SELECT * FROM \"{}\"", table);
        let mut stream = sqlx::query(&select_sql).fetch(pool);

        let mut row_count: u64 = 0;
        while let Some(row) = stream.try_next().await.map_err(|e| e.to_string())? {
            let vals: Vec<String> = (0..row.len()).map(|i| cell_to_sql_literal(&row, i)).collect();
            writeln!(file, "{} ({});", insert_prefix, vals.join(", "))
                .map_err(|e| e.to_string())?;
            row_count += 1;
        }

        if row_count == 0 {
            writeln!(file, "-- (table is empty)").map_err(|e| e.to_string())?;
        }
        writeln!(file).map_err(|e| e.to_string())?;
        Ok(row_count)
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

    /// 列出导出任务（仅当前操作人可见）
    pub async fn list(
        state: &AppState,
        operator: &str,
        ip: &str,
    ) -> AppResult<Vec<ExportJobResponse>> {
        let rows = sqlx::query_as::<_, ExportJobResponse>(
            r#"SELECT id, task_name, operator, target_project, target_db,
                      export_kind, status, file_path, file_size, error_log,
                      created_at, completed_at
               FROM admin_export_jobs
               WHERE operator = $1
               ORDER BY created_at DESC LIMIT 100"#,
        )
        .bind(operator)
        .fetch_all(&state.admin_pool)
        .await?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            "db_admin",
            "db_admin",
            "export_list",
            "list export jobs",
            rows.len() as i64,
            "normal",
        ).await;

        Ok(rows)
    }

    /// 获取单个任务（仅当前操作人可见）
    pub async fn get(
        state: &AppState,
        id: i64,
        operator: &str,
        ip: &str,
    ) -> AppResult<ExportJobResponse> {
        let row = sqlx::query_as::<_, ExportJobResponse>(
            r#"SELECT id, task_name, operator, target_project, target_db,
                      export_kind, status, file_path, file_size, error_log,
                      created_at, completed_at
               FROM admin_export_jobs WHERE id = $1 AND operator = $2"#,
        )
        .bind(id)
        .bind(operator)
        .fetch_optional(&state.admin_pool)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("export job {} not found", id)))?;

        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &row.target_project,
            &row.target_db,
            "export_get",
            &format!("get export job id={}", id),
            1,
            "normal",
        ).await;

        Ok(row)
    }
}

// ============================================================
// 导出辅助函数
// ============================================================

/// 按列类型解码为字符串（用于 CSV）
///
/// 修复历史 bug：旧代码用 `Option<String>` 统一解码，
/// 对 int/bool/timestamp/jsonb 列会失败取到空值。
fn cell_to_string(row: &sqlx::postgres::PgRow, i: usize) -> String {
    use sqlx::{Column, TypeInfo, Row, ValueRef};

    let col = match row.columns().get(i) {
        Some(c) => c,
        None => return String::new(),
    };
    let type_name = col.type_info().name();

    // 先用 raw value 检测 NULL，避免对 NULL 做 decode 触发类型不匹配
    let raw = match row.try_get_raw(i) {
        Ok(v) => v,
        Err(_) => return String::new(),
    };
    if raw.is_null() {
        return String::new();
    }

    macro_rules! decode {
        ($t:ty) => {
            match row.try_get::<Option<$t>, _>(i) {
                Ok(Some(v)) => return v.to_string(),
                _ => {}
            }
        };
    }

    match type_name {
        "BOOL" | "BOOLEAN" => decode!(bool),
        "INT2" | "SMALLINT" => decode!(i16),
        "INT4" | "INTEGER" | "INT" => decode!(i32),
        "INT8" | "BIGINT" => decode!(i64),
        "FLOAT4" | "REAL" => decode!(f32),
        "FLOAT8" | "DOUBLE PRECISION" => decode!(f64),
        "TEXT" | "VARCHAR" | "CHAR" | "BPCHAR" | "NAME" => decode!(String),
        "NUMERIC" | "DECIMAL" => decode!(String), // text representation
        "TIMESTAMP" => decode!(chrono::NaiveDateTime),
        "TIMESTAMPTZ" => decode!(chrono::DateTime<chrono::Utc>),
        "DATE" => decode!(chrono::NaiveDate),
        "TIME" => decode!(chrono::NaiveTime),
        "UUID" => decode!(uuid::Uuid),
        "JSON" | "JSONB" => decode!(serde_json::Value),
        "BYTEA" => return "<binary>".into(),
        _ => {}
    }

    // 兜底：尝试按 text 解码
    row.try_get::<Option<String>, _>(i)
        .ok()
        .flatten()
        .unwrap_or_default()
}

/// 按列类型解码为 SQL 字面量（用于 SQL 导出 INSERT 语句）
///
/// - NULL  → NULL
/// - 字符串/时间/JSON → '...'（单引号转义为 ''）
/// - 数字/bool → 裸值
fn cell_to_sql_literal(row: &sqlx::postgres::PgRow, i: usize) -> String {
    use sqlx::{Column, TypeInfo, Row, ValueRef};

    let col = match row.columns().get(i) {
        Some(c) => c,
        None => return "NULL".into(),
    };
    let type_name = col.type_info().name();

    let raw = match row.try_get_raw(i) {
        Ok(v) => v,
        Err(_) => return "NULL".into(),
    };
    if raw.is_null() {
        return "NULL".into();
    }

    macro_rules! lit_num {
        ($t:ty) => {
            match row.try_get::<Option<$t>, _>(i) {
                Ok(Some(v)) => return v.to_string(),
                _ => {}
            }
        };
    }

    // 数值与布尔：裸值
    match type_name {
        "BOOL" | "BOOLEAN" => {
            if let Ok(Some(v)) = row.try_get::<Option<bool>, _>(i) {
                return if v { "TRUE".into() } else { "FALSE".into() };
            }
        }
        "INT2" | "SMALLINT" => lit_num!(i16),
        "INT4" | "INTEGER" | "INT" => lit_num!(i32),
        "INT8" | "BIGINT" => lit_num!(i64),
        "FLOAT4" | "REAL" => lit_num!(f32),
        "FLOAT8" | "DOUBLE PRECISION" => lit_num!(f64),
        _ => {}
    }

    // 字符串族：单引号包裹 + 转义
    let quote_str = |s: String| -> String {
        let escaped = s.replace('\'', "''");
        format!("'{}'", escaped)
    };

    macro_rules! lit_str {
        ($t:ty) => {
            match row.try_get::<Option<$t>, _>(i) {
                Ok(Some(v)) => return quote_str(v.to_string()),
                _ => {}
            }
        };
    }

    match type_name {
        "TEXT" | "VARCHAR" | "CHAR" | "BPCHAR" | "NAME" | "NUMERIC" | "DECIMAL" => lit_str!(String),
        "TIMESTAMP" => lit_str!(chrono::NaiveDateTime),
        "TIMESTAMPTZ" => lit_str!(chrono::DateTime<chrono::Utc>),
        "DATE" => lit_str!(chrono::NaiveDate),
        "TIME" => lit_str!(chrono::NaiveTime),
        "UUID" => lit_str!(uuid::Uuid),
        "JSON" | "JSONB" => lit_str!(serde_json::Value),
        "BYTEA" => {
            if let Ok(Some(v)) = row.try_get::<Option<Vec<u8>>, _>(i) {
                let hex: String = v.iter().map(|b| format!("{:02x}", b)).collect();
                return format!("'\\x{}'::bytea", hex);
            }
        }
        _ => {}
    }

    // 兜底：按 text 解码后单引号包裹
    match row.try_get::<Option<String>, _>(i) {
        Ok(Some(s)) => quote_str(s),
        _ => "NULL".into(),
    }
}

/// 把 information_schema.columns.data_type 映射成 PG 建表语法
///
/// information_schema 返回的是小写通用名（如 "integer", "timestamp without time zone"），
/// 需要转成更标准的 PG DDL 类型声明。
fn format_pg_type(
    data_type: &str,
    char_len: Option<i32>,
    num_prec: Option<i64>,
    num_scale: Option<i64>,
) -> String {
    match data_type {
        // 字符族
        "character varying" => {
            match char_len {
                Some(n) => format!("varchar({})", n),
                None => "varchar".into(),
            }
        }
        "character" => {
            match char_len {
                Some(n) => format!("char({})", n),
                None => "char".into(),
            }
        }
        "text" => "text".into(),
        // 整数族
        "smallint" => "smallint".into(),
        "integer" => "integer".into(),
        "bigint" => "bigint".into(),
        // 浮点
        "real" => "real".into(),
        "double precision" => "double precision".into(),
        // 精确数值
        "numeric" => {
            match (num_prec, num_scale) {
                (Some(p), Some(s)) if s > 0 => format!("numeric({}, {})", p, s),
                (Some(p), _) => format!("numeric({})", p),
                _ => "numeric".into(),
            }
        }
        "decimal" => {
            match (num_prec, num_scale) {
                (Some(p), Some(s)) if s > 0 => format!("decimal({}, {})", p, s),
                (Some(p), _) => format!("decimal({})", p),
                _ => "decimal".into(),
            }
        }
        // 布尔
        "boolean" => "boolean".into(),
        // 时间族
        "timestamp without time zone" => "timestamp".into(),
        "timestamp with time zone" => "timestamptz".into(),
        "date" => "date".into(),
        "time without time zone" => "time".into(),
        "time with time zone" => "timetz".into(),
        // JSON
        "json" => "json".into(),
        "jsonb" => "jsonb".into(),
        // UUID
        "uuid" => "uuid".into(),
        // 二进制
        "bytea" => "bytea".into(),
        // 其他：原样返回（如 user-defined types: vector, enum 等）
        other => other.into(),
    }
}
