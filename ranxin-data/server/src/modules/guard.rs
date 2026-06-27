use sqlparser::ast::{Statement, ObjectType};
use sqlparser::dialect::PostgreSqlDialect;
use sqlparser::parser::Parser;

use crate::error::{AppError, AppResult};

/// SQL 安全拦截器
///
/// 落实白皮书 2.4 节「高危阻断拦截器」：
///   严禁执行 DROP, TRUNCATE, ALTER 等毁灭性 DDL 语句
///
/// 实现方式：基于 sqlparser-rs AST 解析，比正则更可靠。
/// 仅允许 SELECT 查询通过；任何 DDL/DML 写操作直接拦截。
pub struct SqlGuard;

impl SqlGuard {
    /// 校验 SQL 是否为只读 SELECT
    ///
    /// 通过：返回解析后的 Statement 列表
    /// 拦截：返回 SqlBlocked 错误
    pub fn validate_readonly(sql: &str) -> AppResult<Vec<Statement>> {
        let dialect = PostgreSqlDialect {};
        let statements = Parser::parse_sql(&dialect, sql)
            .map_err(|e| AppError::SqlParse(format!("SQL parse failed: {}", e)))?;

        for stmt in &statements {
            match stmt {
                Statement::Query(_) => continue,
                Statement::Drop { object_type, .. } => {
                    return Err(AppError::SqlBlocked(format!(
                        "blocked DROP on {:?}: destructive DDL forbidden",
                        object_type
                    )));
                }
                Statement::Truncate { .. } => {
                    return Err(AppError::SqlBlocked("blocked TRUNCATE: destructive DDL forbidden".into()));
                }
                Statement::Alter { .. } => {
                    return Err(AppError::SqlBlocked("blocked ALTER: schema change forbidden".into()));
                }
                Statement::Delete { .. } => {
                    return Err(AppError::SqlBlocked("blocked DELETE: write operation forbidden".into()));
                }
                Statement::Insert { .. } => {
                    return Err(AppError::SqlBlocked("blocked INSERT: write operation forbidden".into()));
                }
                Statement::Update { .. } => {
                    return Err(AppError::SqlBlocked("blocked UPDATE: write operation forbidden".into()));
                }
                Statement::Create { .. } => {
                    return Err(AppError::SqlBlocked("blocked CREATE: DDL forbidden".into()));
                }
                _ => {
                    return Err(AppError::SqlBlocked(format!(
                        "blocked non-SELECT statement: {:?}",
                        stmt
                    )));
                }
            }
        }
        Ok(statements)
    }

    /// 校验导入 SQL（允许 DDL/DML，但仍拦截 DROP/TRUNCATE）
    ///
    /// 导入场景需要建表和插入数据，故放宽到允许 CREATE/INSERT/UPDATE/DELETE，
    /// 但毁灭性操作 DROP/TRUNCATE/ALTER 仍拦截。
    pub fn validate_import(sql: &str) -> AppResult<Vec<Statement>> {
        let dialect = PostgreSqlDialect {};
        let statements = Parser::parse_sql(&dialect, sql)
            .map_err(|e| AppError::SqlParse(format!("SQL parse failed: {}", e)))?;

        for stmt in &statements {
            match stmt {
                Statement::Drop { object_type, .. } => {
                    return Err(AppError::SqlBlocked(format!(
                        "blocked DROP on {:?} in import: destructive DDL forbidden",
                        object_type
                    )));
                }
                Statement::Truncate { .. } => {
                    return Err(AppError::SqlBlocked("blocked TRUNCATE in import: destructive DDL forbidden".into()));
                }
                Statement::Alter { .. } => {
                    return Err(AppError::SqlBlocked("blocked ALTER in import: schema change forbidden".into()));
                }
                _ => continue,
            }
        }
        Ok(statements)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_select_passes() {
        assert!(SqlGuard::validate_readonly("SELECT * FROM users WHERE id = 1").is_ok());
    }

    #[test]
    fn test_drop_blocked() {
        assert!(SqlGuard::validate_readonly("DROP TABLE users").is_err());
    }

    #[test]
    fn test_truncate_blocked() {
        assert!(SqlGuard::validate_readonly("TRUNCATE TABLE users").is_err());
    }

    #[test]
    fn test_delete_blocked() {
        assert!(SqlGuard::validate_readonly("DELETE FROM users WHERE id = 1").is_err());
    }

    #[test]
    fn test_import_allows_insert() {
        assert!(SqlGuard::validate_import("INSERT INTO users (name) VALUES ('test')").is_ok());
    }

    #[test]
    fn test_import_blocks_drop() {
        assert!(SqlGuard::validate_import("DROP TABLE users").is_err());
    }
}
