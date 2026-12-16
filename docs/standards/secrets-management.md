# 凭证与环境变量管理规范

## 目标

确保 Ranxin 微服务生态下的所有凭证（数据库密码、API Key、JWT Secret 等）管理遵循：

- **明文不入库**：`.env` 明文文件**严禁**提交 Git，由 `.gitignore` 强制排除。
- **加密可入仓**：`.env.enc` 为 AES-256-GCM 加密后的产物，可入库，由持有密钥的人在部署时解密为 `.env`。
- **位置统一**：每个子系统的 `.env` 固定放在**子系统根目录**（与 `docker-compose.yaml` 同级），由 `env_file: - .env` 加载。
- **零硬编码**：`docker-compose.yaml` / Dockerfile / 业务代码中**严禁**出现明文凭证。
- **SSOT**：跨子系统共享的凭证（如 PG 业务账号）集中在 `infra/ranxin-data/.env`，由 `init-databases.sh` 在初始化时消费。

---

## 1. 文件约定

| 文件 | 位置 | 是否入库 | 用途 |
|------|------|----------|------|
| `.env` | 子系统根目录 | ❌ 否（`.gitignore` 排除） | 运行时明文凭证，由 `.env.enc` 解密生成 |
| `.env.enc` | 子系统根目录 | ✅ 是 | `.env` 的 AES-256-GCM 加密产物 |
| `.env.example` | 不创建 | ❌ 否 | 本仓库只使用 `.env.enc` 作为入库凭证参照 |
| 根 `.env` | 仓库根目录，仅本机 | ❌ 否 | 保存部署工具的 `ENV_VAULT_PASSWORD`；不注入业务容器 |
| 根 `.env.enc` | 仓库根目录 | ✅ 是 | 根 `.env` 的加密备份，可使用同一口令加密 |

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

使用 Compose `env_file` 的子系统把 `.env` 放在子系统根目录（与 Compose 文件同级），通过相对路径加载。下表是定位示例，不是配置全量或实际值；其他模块依其现行 Compose 和配置源码核对。查文档不授予读取明文、创建账号或写入凭证的权限。

| 子系统 | `.env` 路径 | 主要变量 |
|--------|------------|----------|
| `ranxin-data` | `infra/ranxin-data/.env` | `POSTGRES_USER/PASSWORD`、各业务库账号（`TOOLS_DB_*` / `MEMORY_DB_*` / `VIEW_DB_*` / `CONTROL_DB_*`）、`DB_ADMIN_*` |
| `ranxin-view` | `apps/ranxin-view/.env` | `DATABASE_URL`（PG 连接串，内嵌密码）、`JWT_SECRET`、`ADMIN_USER/PASS` |
| `ranxin-tools` | `apps/ranxin-tools/.env` | `DATABASE_URL`、`COS_*` |
| `ranxin-agent-memory` | `apps/ranxin-agent-memory/.env` | `DATABASE_URL`、`EMBEDDER_*`、`LLM_*` |
| `ranxin-control` | `apps/ranxin-control/.env` | `DATABASE_URL`、`CONTROL_DB_*`、`GATEWAY_CONFIG_DIR` |

---

## 3. 跨子系统凭证的 SSOT 规则

### 3.1 PG 业务账号

PG 实例由 `ranxin-data` 托管，业务账号由 `init-databases.sh` 在 PG 容器首次启动时创建。因此：

- **凭证定义在 `infra/ranxin-data/.env`**：如 `VIEW_DB_USER=view_app` / `VIEW_DB_PASSWORD=xxx`。
- **业务子系统通过 `DATABASE_URL` 内嵌消费**：连接串使用 PG 唯一容器名 `ranxin-postgres-data:5432`，密码从定义源同步，不重复声明另一套 `VIEW_DB_USER/PASSWORD`。文档示例只使用占位，不写真实凭证。
- **两边密码必须一致**：修改密码时必须同步更新 `infra/ranxin-data/.env.enc` 与业务子系统的 `.env.enc`。

### 3.2 加密密钥本身

- `.env.enc` 的加密口令保存在本地仓库根 `.env` 的 `ENV_VAULT_PASSWORD`；它是本机明文配置，Git 忽略不代表已加密。仅在发布或用户明确授权的凭证维护时由工具读取，普通开发、纯构建和文档任务不读取。
- 按本项目已选定的方式，允许使用同一口令把包含 `ENV_VAULT_PASSWORD` 的根 `.env` 加密为根 `.env.enc` 并入库；全仓 lock/unlock 包含这两个根文件，`--root-only` 仅处理根配置，`--dir <子系统>` 不处理根配置。rm 仍保留根明文，避免清理业务环境时删除工具的口令来源。
- 根 `.env` 明文继续排除 Git、Docker 构建上下文和服务器文件同步，访问权限限制为部署人。新克隆只有根 `.env.enc` 时，仍须由部署人提供已知口令，经标准输入执行 `unlock --root-only --password-stdin` 恢复根配置；工具不会从密文本身自动取得首次解密口令。恢复后校验配置并限制权限，部署人另行离线保管恢复口令。
- 口令不进入命令行参数、终端回显、日志或文档；SSH 传递使用进程内管道和标准输入，服务器不持久保存根口令文件。详细发布步骤见 [构建与发布规则](../guides/build-release.md)。
- DB-Admin 的 `db_password` 字段加密密钥（`DB_ADMIN_AES_KEY`）例外：它本身是凭证，放在 `infra/ranxin-data/.env` 里。

---

## 4. 修改凭证的 SOP

### 4.1 新增凭证变量

1. 仅在明确授权的凭证维护或发布中，解密目标子系统根目录的 `.env.enc` 为 `.env`；已有本地明文时先比对，不能盲目覆盖。
2. 在 `.env` 中追加新变量。
3. 重新加密为 `.env.enc`（覆盖入库版本）。
4. 若该变量需被 `init-databases.sh` 消费（如新增 PG 业务账号），同步在 `infra/ranxin-data/.env` 里追加，并修改 `init-databases.sh`。
5. 若该变量需被容器消费，确认 `env_file: - .env` 已加载。`env_file` 是容器环境注入，不等于 Compose 文件插值；涉及 `${VAR}` 时还须核对 Compose 实际读取的环境来源及优先级。
6. 新增业务角色时，同时核对 DB-Admin 启动自愈的角色映射及授权；旧数据卷不会重新执行 PG 首次初始化脚本。

### 4.2 修改 PG 业务账号密码

本节仅在当前任务已授权凭证轮换及目标环境时执行；普通配置编辑不自动授权数据库变更和服务重启。

1. 明确目标角色、消费服务和切换窗口，保留可恢复的旧配置并验证备份；禁止在输出或版本库记录密码。
2. 同步准备 `infra/ranxin-data/.env` 的角色密码与消费方 `DATABASE_URL`；保留数据库数据。
3. 在授权环境使用管理连接执行目标角色的 `ALTER ROLE` 密码轮换；避免把明文密码放到命令行参数或日志。修改 PG 初始化变量本身不会更新已有角色。
4. 在本地使用根 `.env` 中的口令重新加密所有受影响的 `.env.enc`，确认明文仍被 Git 忽略。
5. 在授权窗口重建/更新消费容器使新环境变量生效，验证新连接和服务健康；失败按轮换方案恢复角色与消费配置的一致性。仅 `restart` 通常不会重新读取 Compose 的环境注入。

**禁止把清空 `pgdata-data` 卷作为密码轮换步骤。** 仅在用户明确要求重置可丢弃环境、确认具体目标与数据处置后，才可另行执行数据重置流程。

### 4.3 加密工具与操作范围

根目录 `scripts/env-vault.js` 的 lock/unlock 默认扫描根配置与子目录，使用 `--dir <子系统>` 限定子目录，使用 `--root-only` 仅处理根 `.env` / `.env.enc`；两种范围参数互斥。rm 仅清理子目录业务明文，始终保留根环境文件。lock/unlock 从根 `.env` 读取口令，或用 `--password-stdin` 接收标准输入，禁止把真实口令作为位置参数。工具由 Bun 1.4+ 运行（使用内置 `node:util.parseEnv`）。使用方式见 [任务流程](../guides/ai-workflows.md)。执行前核对扫描范围、已有明文和加密备份，执行后检查变更清单。缺少口令时报告尚未加密，不能编造口令或把明文入库。

加密口令轮换只改变密文的包装，不修改业务密码、SSH 密码或数据库角色。先在内存中用旧口令验证并解密全部目标，生成新密文后逐份解密并与原字节比对，全部通过才替换；保留已有业务 `.env`。根配置的口令变量和根 `.env.enc` 也须一起更新，保持备份一致。常规 lock 遇到任一已有密文无法验证时须在写入前终止，禁止静默用新口令覆盖。历史 Git 中的旧密文仍需要原口令，不重写历史。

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

本规范是 [根规则](../../AGENTS.md)“数据与凭证”条款的详细正文。DB-Admin 的 `db_password` 使用 AES-256-GCM 加密；密钥长度必须经解码验证为 32 字节。加密口令、运行时密钥和业务账号密码是不同凭证，不互相替代。

涉及以下场景时**必须先读本规范**：

- 新增子系统并需要 `.env`
- 修改任何 `.env` / `.env.enc`
- 新增 PG 业务账号或修改密码
- 编写或修改 `docker-compose.yaml` 的 `env_file` / `environment` 块
- 处理任何"凭证""密码""API Key""Secret"相关的任务
