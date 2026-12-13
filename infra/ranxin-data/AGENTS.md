# ranxin-data 工作约定

先遵循 [根规则](../../AGENTS.md)，本文件适用于 `infra/ranxin-data/`。

## 数据基础设施边界

- `server/` 是 Rust + Axum DB-Admin，`web/` 是 Vue 3 + Vite；PostgreSQL/pgvector 为共享状态服务，保留原生数据库端口。
- 修改 Schema 必须先读 [迁移规范](../../docs/standards/database-migrations.md)；业务 migration 位于 `migrations/<domain>/`，在 `server/src/db.rs` 的 `BUSINESS_MIGRATIONS` 注册。
- 当前业务迁移没有“每版本只执行一次”的保证，每次启动重放。验证重复执行与已有数据保留；一次性修复不能混入重放脚本。
- 数据导入/导出、SqlGuard 和审计遵循 [架构规范](../../docs/standards/architecture.md)的数据层约束。事务、权限与流式处理测试使用隔离数据库。
- 业务账号只持有所属库所需 DML；DB-Admin 的资产元数据写权限、业务库只读权限及迁移超管连接分开理解。
- 凭证定义与轮换遵循 [凭证规范](../../docs/standards/secrets-management.md)，修改密码保留现有数据卷，不回显连接串或加密密钥。

## 验证命令

| 工作目录 | 命令 | 用途 |
| --- | --- | --- |
| `web/` | `bun run build` | Vite 构建 |
| `server/` | `cargo check`；`cargo test` | 编译与相关 Rust 测试 |

当前前端未声明 `test`、`lint` 或类型检查脚本。迁移/权限/任务处理变更还须使用独立 PG 验证真实行为，记录未具备的环境条件；纯文档变更不启动 DB-Admin，以免重放真实迁移。
