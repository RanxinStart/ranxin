use sqlparser::ast::{Expr, Statement, Value};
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
///
/// 注意：sqlparser 0.53 的 Statement 变体结构与早期版本不同，
/// 这里采用「显式匹配已知变体 + 字符串兜底」的稳健策略，避免版本耦合。
pub struct SqlGuard;

/// 判断语句是否为毁灭性 DDL（DROP / TRUNCATE / ALTER）
fn is_destructive(stmt: &Statement) -> bool {
    let s = stmt.to_string().to_ascii_lowercase();
    s.starts_with("drop ")
        || s.starts_with("truncate ")
        || s.starts_with("alter ")
}

/// 判断语句是否为写操作（INSERT / UPDATE / DELETE）
fn is_write_op(stmt: &Statement) -> bool {
    let s = stmt.to_string().to_ascii_lowercase();
    s.starts_with("insert ")
        || s.starts_with("update ")
        || s.starts_with("delete ")
}

/// 判断语句是否为 DDL（CREATE / DROP / ALTER / TRUNCATE）
pub(crate) fn is_ddl(stmt: &Statement) -> bool {
    let s = stmt.to_string().to_ascii_lowercase();
    s.starts_with("create ")
        || s.starts_with("drop ")
        || s.starts_with("alter ")
        || s.starts_with("truncate ")
}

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
                _ if is_destructive(stmt) => {
                    return Err(AppError::SqlBlocked(
                        "blocked destructive DDL (DROP/TRUNCATE/ALTER): forbidden".into(),
                    ));
                }
                _ if is_write_op(stmt) => {
                    return Err(AppError::SqlBlocked(
                        "blocked write operation (INSERT/UPDATE/DELETE): read-only mode".into(),
                    ));
                }
                _ if is_ddl(stmt) => {
                    return Err(AppError::SqlBlocked("blocked DDL (CREATE): read-only mode".into()));
                }
                _ => {
                    return Err(AppError::SqlBlocked(format!(
                        "blocked non-SELECT statement: {}",
                        stmt
                    )));
                }
            }
        }
        Ok(statements)
    }

    /// 校验只读 SELECT 并强制/收紧 LIMIT
    ///
    /// 相比外层再包一层 `SELECT * FROM (...) LIMIT n`，直接修改 AST 的 limit 节点
    /// 能保留原 SQL 的排序、聚合、UNION 等语义，仅在没有 LIMIT 时追加默认 LIMIT，
    /// 或在 LIMIT 超过最大值时收紧到最大值。
    pub fn prepare_readonly(
        sql: &str,
        default_limit: usize,
        max_limit: usize,
    ) -> AppResult<String> {
        let dialect = PostgreSqlDialect {};
        let mut statements = Parser::parse_sql(&dialect, sql)
            .map_err(|e| AppError::SqlParse(format!("SQL parse failed: {}", e)))?;

        if statements.len() != 1 {
            return Err(AppError::SqlBlocked(
                "only a single SELECT statement is allowed".into(),
            ));
        }

        let stmt = statements.into_iter().next().unwrap();
        match stmt {
            Statement::Query(mut query) => {
                match &query.limit {
                    None => {
                        query.limit = Some(Expr::Value(Value::Number(
                            default_limit.to_string(),
                            false,
                        )));
                    }
                    Some(Expr::Value(Value::Number(n, _))) => {
                        if let Ok(v) = n.parse::<usize>() {
                            let clamped = v.min(max_limit);
                            if clamped != v {
                                query.limit = Some(Expr::Value(Value::Number(
                                    clamped.to_string(),
                                    false,
                                )));
                            }
                        }
                    }
                    _ => {}
                }
                Ok(query.to_string())
            }
            _ => Err(AppError::SqlBlocked("only SELECT query is allowed".into())),
        }
    }

    /// 校验导入 SQL（允许 DDL/DML，但仍拦截 DROP/TRUNCATE/ALTER）
    ///
    /// 导入场景需要建表和插入数据，故放宽到允许 CREATE/INSERT/UPDATE/DELETE，
    /// 但毁灭性操作 DROP/TRUNCATE/ALTER 仍拦截。
    pub fn validate_import(sql: &str) -> AppResult<Vec<Statement>> {
        let dialect = PostgreSqlDialect {};
        let statements = Parser::parse_sql(&dialect, sql)
            .map_err(|e| AppError::SqlParse(format!("SQL parse failed: {}", e)))?;

        for stmt in &statements {
            if is_destructive(stmt) {
                return Err(AppError::SqlBlocked(
                    "blocked destructive DDL (DROP/TRUNCATE/ALTER) in import: forbidden".into(),
                ));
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
