# 凭证与环境变量管理规范

## 目标

确保 Ranxin 微服务生态下的所有凭证（数据库密码、API Key、JWT Secret 等）管理遵循：

- **明文不入库**：`.env` 明文文件**严禁**提交 Git，由 `.gitignore` 强制排除。
- **加密可入仓**：`.env.enc` 为 AES-256-GCM 加密后的产物，可入库，由持有密钥的人在部署时解密为 `.env`。
- **位置统一**：每个子系统的 `.env` 固定放在**子系统根目录**（与 `docker-compose.yaml` 同级），由 `env_file: - .env` 加载。
- **零硬编码**：`docker-compose.yaml` / Dockerfile / 业务代码中**严禁**出现明文凭证。
- **SSOT**：跨子系统共享的凭证（如 PG 业务账号）集中在 `ranxin-data/.env`，由 `init-databases.sh` 在初始化时消费。

---

## 1. 文件约定

| 文件 | 位置 | 是否入库 | 用途 |
|------|------|----------|------|
| `.env` | 子系统根目录 | ❌ 否（`.gitignore` 排除） | 运行时明文凭证，由 `.env.enc` 解密生成 |
| `.env.enc` | 子系统根目录 | ✅ 是 | `.env` 的 AES-256-GCM 加密产物 |
| `.env.example` | 子系统根目录 | ✅ 是（可选） | 模板，开源项目须提供 |

### `.gitignore` 强制规则

每个子系统的 `.gitignore` **必须**包含：

```gitignore
# 凭证与环境（明文 .env 绝不入库；.env.enc 为加密后可入仓产物）
.env
.env.*
!.env*.enc
```

---

## 2. 子系统 `.env` 位置约定

所有子系统的 `.env` 固定放在子系统根目录（与 `docker-compose.yaml` 同级），通过 `env_file: - .env` 加载（相对路径，相对于 compose 文件所在目录）。

| 子系统 | `.env` 路径 | 主要变量 |
|--------|------------|----------|
| `ranxin-data` | `ranxin-data/.env` | `POSTGRES_USER/PASSWORD`、各业务库账号（`TOOLS_DB_*` / `MEMORY_DB_*` / `VIEW_DB_*` / `CONTROL_DB_*`）、`DB_ADMIN_*` |
| `ranxin-view` | `ranxin-view/.env` | `DATABASE_URL`（PG 连接串，内嵌密码）、`JWT_SECRET`、`ADMIN_USER/PASS` |
| `ranxin-tools` | `ranxin-tools/.env` | `DATABASE_URL`、`COS_*` |
| `ranxin-agent-memory` | `ranxin-agent-memory/.env` | `DATABASE_URL`、`EMBEDDER_*`、`LLM_*` |
| `ranxin-control` | `ranxin-control/.env` | `DATABASE_URL`、`CONTROL_DB_*`、`GATEWAY_CONFIG_DIR` |

---

## 3. 跨子系统凭证的 SSOT 规则

### 3.1 PG 业务账号

PG 实例由 `ranxin-data` 托管，业务账号由 `init-databases.sh` 在 PG 容器首次启动时创建。因此：

- **凭证定义在 `ranxin-data/.env`**：如 `VIEW_DB_USER=view_app` / `VIEW_DB_PASSWORD=xxx`。
- **业务子系统通过 `DATABASE_URL` 内嵌消费**：如 `ranxin-view/.env` 里写 `DATABASE_URL=postgres://view_app:xxx@postgres-data:5432/db_ranxin_view`，密码以连接串形式传递，不重复声明 `VIEW_DB_USER/PASSWORD`。
- **两边密码必须一致**：修改密码时必须同步更新 `ranxin-data/.env.enc` 与业务子系统的 `.env.enc`。

### 3.2 加密密钥本身

- `.env.enc` 的 AES 加密密钥**不在任何 `.env` 文件中**，由部署人持有（离线保管）。
- DB-Admin 的 `db_password` 字段加密密钥（`DB_ADMIN_AES_KEY`）例外：它本身是凭证，放在 `ranxin-data/.env` 里。

---

## 4. 修改凭证的 SOP

### 4.1 新增凭证变量

1. 解密子系统根目录的 `.env.enc` 为 `.env`（部署人离线操作）。
2. 在 `.env` 中追加新变量。
3. 重新加密为 `.env.enc`（覆盖入库版本）。
4. 若该变量需被 `init-databases.sh` 消费（如新增 PG 业务账号），同步在 `ranxin-data/.env` 里追加，并修改 `init-databases.sh`。
5. 若该变量需被 `docker-compose.yaml` 引用，确认 `env_file: - .env` 已加载（默认全量加载）。

### 4.2 修改 PG 业务账号密码

1. 修改 `ranxin-data/.env` 里的 `XXX_DB_PASSWORD`。
2. 修改业务子系统 `.env` 里 `DATABASE_URL` 中内嵌的密码。
3. 重新加密两个 `.env.enc`。
4. **清空 `pgdata-data` 卷重新初始化**（或手动 `ALTER ROLE` 修改密码）。
5. 重启业务子系统容器。

---

## 5. docker-compose.yaml 编写规则

### 5.1 必须使用 `env_file`

```yaml
services:
  server:
    env_file:
      - .env   # 相对路径，相对于 docker-compose.yaml 所在目录
    environment:
      # 仅声明非敏感的运行时变量（如 TZ、RUST_LOG）
      TZ: Asia/Shanghai
      RUST_LOG: info
```

### 5.2 严禁的行为

- ❌ 在 `docker-compose.yaml` 中硬编码任何密码、Key、Secret。
- ❌ 在 `environment:` 块里写明文凭证（应放进 `.env` 由 `env_file` 加载）。
- ❌ 在 Dockerfile `ENV` 里写明文凭证。
- ❌ 在业务代码里硬编码凭证（应通过 `std::env::var` 读取）。

### 5.3 端口变量的留空陷阱

对于有代码默认值的变量（如 `PORT`）：

- ✅ 不使用就**整行删除** `.env` 中的该行。
- ❌ **绝对禁止**写成 `PORT=`（留空），会被解析为空字符串 `""`，触发类型转换 Panic。

---

## 6. 与 AGENTS.md 的关系

本规范是 [AGENTS.md Prime Directive #17](../../AGENTS.md) 的实施细则：

> **[NEVER]** 凭证（`.env`、密码）严禁入库或提交 Git；DB-Admin 的 `db_password` 必须 AES-256-GCM 加密存储。

涉及以下场景时**必须先读本规范**：

- 新增子系统并需要 `.env`
- 修改任何 `.env` / `.env.enc`
- 新增 PG 业务账号或修改密码
- 编写或修改 `docker-compose.yaml` 的 `env_file` / `environment` 块
- 处理任何"凭证""密码""API Key""Secret"相关的任务
