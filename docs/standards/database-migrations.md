# 数据库迁移规范

## 目标

确保 Ranxin 多库架构下的 Schema 变更是：

- **单一事实来源**：所有 DDL 集中在 `ranxin-data/migrations/` 下管理。
- **幂等可重复**：每条 migration 脚本都必须使用 `IF NOT EXISTS` / `CREATE OR REPLACE` 等幂等语法，允许重复执行不报错。
- **自动应用**：除首次初始化外，DB-Admin Server 每次启动时自动按顺序应用所有业务库 migration，无需手动进容器执行。
- **业务服务无 DDL**：业务子系统只持有 DML 权限，不执行任何 Schema 变更。

## 目录结构

```
ranxin-data/migrations/
├── admin/        # db_admin 元数据库迁移
├── common/       # db_ranxin_common 业务库迁移
├── control/      # db_ranxin_control 业务库迁移
├── memory/       # db_ranxin_memory 业务库迁移
├── tools/        # db_ranxin_tools 业务库迁移
└── view/         # db_ranxin_view 业务库迁移（如启用）
```

命名规范：

```
V__<主版本>.<次版本>.<补丁>__<简短描述>.sql
```

例如：

- `V__1.0.0__init_schema.sql`
- `V__1.1.0__prompt_item_version_archive.sql`

## 自动应用机制

### 1. 首次部署：`init-databases.sh`

Postgres 容器首次创建数据卷时，会自动执行挂载在 `/docker-entrypoint-initdb.d/` 的 `init-databases.sh`：

- 创建各业务数据库（`db_ranxin_common`、`db_ranxin_tools` 等）。
- 创建最小特权业务账号并授权（仅 `SELECT/INSERT/UPDATE/DELETE`）。
- 创建 DB-Admin 账号（跨库只读 + db_admin 读写）。
- 使用 `POSTGRES_USER`（超管）集中执行 migration 脚本。

### 2. 后续升级：DB-Admin Server 启动时自动迁移

`ranxin-data/server` 在启动时会执行以下步骤：

1. `db::migrate_admin(&admin_pool)`：应用 `migrations/admin/` 下的 DDL。
2. `db::migrate_business_databases(&config)`：使用 `POSTGRES_USER` / `POSTGRES_PASSWORD` 连接各业务库，按版本顺序应用 `migrations/common/`、`migrations/tools/`、`migrations/memory/`、`migrations/control/` 等目录下的 DDL。

因此，新增表/字段/索引时，只需：

1. 在对应目录新增版本化 migration 文件。
2. 在 `ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS` 常量中注册该文件。
3. 重新构建并重启 `ranxin-data` 服务。

DB-Admin Server 启动后会自动完成剩余工作，业务服务重启后即可使用新表。

## 权限模型

| 角色 | 权限范围 |
|---|---|
| `POSTGRES_USER`（超管） | 执行 init 脚本、运行所有 migration（DDL）。仅在 DB-Admin Server 启动时使用。 |
| `<subsystem>_app` | 仅对所属库的已有表执行 `SELECT/INSERT/UPDATE/DELETE`。禁止 DDL。 |
| `db_admin_app` | 跨业务库只读 + `db_admin` 读写。用于 DB-Admin Web 的资产管理、SQL 终端等。 |

## 编写 migration 的约束

1. **幂等**：所有 `CREATE` 语句必须使用 `IF NOT EXISTS`；`ALTER` 前先用 `IF NOT EXISTS` 检查列/索引是否存在。
2. **不可破坏性变更**：禁止直接 `DROP COLUMN`、`DROP TABLE` 等会丢失数据的变更；如需重构，应先新增列/表，再提供数据迁移脚本，最后由 DBA 确认后下架旧对象。
3. **集中管理**：严禁在业务服务的代码或 Dockerfile 中硬编码 DDL。
4. **版本递增**：新文件版本号必须大于当前最大版本号。
5. **注册必填**：新增 migration 文件后必须在 `BUSINESS_MIGRATIONS` 中注册，否则不会自动应用。

## 环境变量

DB-Admin Server 启动迁移依赖以下变量（已包含在 `ranxin-data/.env`）：

| 变量 | 说明 |
|---|---|
| `POSTGRES_USER` | PG 超管账号，默认 `ranxin`。 |
| `POSTGRES_PASSWORD` | PG 超管密码。**必须设置**，否则业务库 migration 会被跳过。 |
| `POSTGRES_HOST` | PG 主机，默认 `ranxin-postgres-data`。 |
| `POSTGRES_PORT` | PG 端口，默认 `5432`。 |

## 故障排查

- 如果业务服务报 `Database error` 且新表不存在，检查 `ranxin-db-admin-server` 日志是否成功执行了 `migrate_business_databases`。
- 如果日志提示 `POSTGRES_PASSWORD not set`，说明 `.env` 缺少超管密码，DB-Admin Server 无法执行 DDL。
- 如果某条 migration 语句失败，日志会打印 `migration statement failed for <db>` 及具体错误；由于语句幂等，下次启动会重试。
