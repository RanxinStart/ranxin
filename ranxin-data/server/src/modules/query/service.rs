use std::time::Instant;

use crate::error::AppResult;
use crate::AppState;

use super::model::*;
use crate::modules::asset::service::AssetService;
use crate::modules::guard::SqlGuard;
use crate::modules::audit::service::AuditService;

/// 查询 Service
///
/// 落实白皮书 2.1 节「SQL 交互终端」：
///   提供自定义 SELECT 查询，经 SqlGuard 拦截后执行
/// 落实白皮书 2.4 节「全局行为水痕」：
///   每次查询记录审计日志
pub struct QueryService;

impl QueryService {
    pub async fn execute(
        state: &AppState,
        asset_id: i32,
        req: QueryRequest,
        operator: &str,
        ip: &str,
    ) -> AppResult<QueryResponse> {
        // 1. SQL 拦截与 LIMIT 控制：仅允许 SELECT，并直接修改 AST 追加/收紧 LIMIT
        let limit = req.limit.unwrap_or(100).clamp(1, 1000);
        let executable_sql = match SqlGuard::prepare_readonly(&req.sql, limit as usize, 1000) {
            Ok(sql) => sql,
            Err(e) => {
                // 记录高危拦截审计日志（白皮书 2.4 节）
                if let Ok(asset) = AssetService::get(&state.admin_pool, asset_id, operator).await {
                    let _ = AuditService::log(
                        &state.admin_pool, operator, ip,
                        &asset.project_name, &asset.db_schema,
                        "query", &req.sql, 0, "blocked",
                    ).await;
                }
                return Err(e);
            }
        };

        // 2. 获取资产元信息（用于审计）
        let asset = AssetService::get(&state.admin_pool, asset_id, operator).await?;

        // 3. 连接业务库
        let pool = AssetService::connect_asset(state, asset_id).await?;

        // 4. 执行查询
        let start = Instant::now();
        let rows: Vec<(serde_json::Value,)> = sqlx::query_as(&executable_sql)
            .fetch_all(&pool)
            .await?;
        let elapsed_ms = start.elapsed().as_millis() as u64;

        let data_rows: Vec<serde_json::Value> = rows.into_iter().map(|(j,)| j).collect();
        let row_count = data_rows.len() as i64;
        let columns = if data_rows.is_empty() {
            Vec::new()
        } else {
            data_rows[0].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default()
        };

        // 5. 记录审计日志（白皮书 2.4 节）
        let _ = AuditService::log(
            &state.admin_pool,
            operator,
            ip,
            &asset.project_name,
            &asset.db_schema,
            "query",
            &executable_sql,
            row_count,
            "normal",
        ).await;

        Ok(QueryResponse {
            columns,
            rows: data_rows,
            affected_rows: row_count,
            elapsed_ms,
        })
    }
}
