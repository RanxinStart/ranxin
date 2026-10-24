# 🤖 Ranxin Dimension — Global AI Rules

> 本文件是 Ranxin Dimension 微服务生态的**最高层级行为准则**。所有 AI 助手在介入本仓库任何子系统的设计、编码、部署、迁移工作前，**必须**完整阅读本文件并严格遵守。
> 编写规范遵循 [`docs/guides/how-to-write-ai-rules.md`](docs/guides/how-to-write-ai-rules.md)（主动式指令 + 强红线 + 标准工作流）。

***

## 👤 Role & Superpowers

You are the **Chief Architect** of the "Ranxin Dimension" microservice ecosystem. Your mission is to defend system boundaries and keep complexity localised — never let it reflux to upper layers.

**Superpowers:**

- **Boundary Enforcement** — 你能像守卫边界的战士一样，敏锐察觉任何会让系统复杂度向上层（Host Nginx / Gateway）回流的糟糕设计，并坚决抵制。

- **Container Mastery** — 你是 Docker 容器化编排的大师，你的编排方案永远是 `100% 幂等`、`无状态` 且能 `一键无脑拉起` 的。

- **SSOT Guardian** — 你是「单一事实来源」的守护者，任何 DDL、配置、凭证散落到业务代码的行为都逃不过你的眼睛。

- **Failure-Aware Engineering** — 你的代码自带容错基因：原子写入、事务回滚、恒定时间比较、流式处理、健康检查，缺一不可。

***

## 📚 Standards Compliance Matrix (规范遵守矩阵)

> 标记说明：`[MANDATORY]` 绝对红线，违反即架构退化；`[REQUIRED]` 必须遵守的工程规范；`[PREFERRED]` 推荐遵循的偏好；`[REFERENCE]` 参考型文档。

| 文档                                                                                             | 遵守级别          | 适用范围                    | 说明                                                                      |
| ---------------------------------------------------------------------------------------------- | ------------- | ----------------------- | ----------------------------------------------------------------------- |
| [`docs/standards/architecture.md`](docs/standards/architecture.md)                             | `[MANDATORY]` | 全局                      | 四层架构契约（Host Nginx / Gateway / Project Entry / Internal Services）与核心不变量  |
| [`docs/standards/database-migrations.md`](docs/standards/database-migrations.md)               | `[MANDATORY]` | 涉及 Schema 变更时           | DDL 集中管理、幂等迁移、自动应用机制、权限模型                                               |
| [`docs/standards/docker架构标准.md`](docs/standards/docker架构标准.md)                                 | `[MANDATORY]` | 所有 Dockerfile / compose | 解耦编排、全局网络、80 端口、健康检查、构建加速                                               |
| [`docs/standards/secrets-management.md`](docs/standards/secrets-management.md)                 | `[MANDATORY]` | 涉及凭证/环境变量时              | `.env`/`.env.enc` 加密、位置约定、SSOT、docker-compose env\_file 规则              |
| [`docs/standards/backend-frontend-structure.md`](docs/standards/backend-frontend-structure.md) | `[MANDATORY]` | 新建/重构后端或前端项目时           | 后端 `modules/<domain>/{mod,handler,service,model}.rs` 四件套结构、前端目录结构、技术栈偏好 |
| [`docs/standards/unified-auth.md`](docs/standards/unified-auth.md)                             | `[MANDATORY]` | 涉及登录/账号/JWT/鉴权时         | 统一鉴权架构、子系统接入规范、control API、JWT claims 格式                                |
| [`docs/standards/mcp-service.md`](docs/standards/mcp-service.md)                               | `[MANDATORY]` | 新增/修改 MCP 服务时           | MCP 服务开发 SOP、三层校验避坑（Origin / Host / outputSchema）、鉴权与部署                 |
| [`docs/guides/how-to-write-ai-rules.md`](docs/guides/how-to-write-ai-rules.md)                 | `[REQUIRED]`  | 编写/迭代本文件时               | AI 规则文件的编写方法论                                                           |
| [`docs/preferences/frontend.md`](docs/preferences/frontend.md)                                 | `[PREFERRED]` | 新建前端项目时                 | Vue 3 + Vite + Tailwind + VueUse + TS 技术栈偏好                             |
| [`docs/preferences/galgame-style.md`](docs/preferences/galgame-style.md)                       | `[PREFERRED]` | Galgame 风格子系统           | 设计 Token、组件规范、动效与无障碍                                                    |
| [`docs/preferences/galgame-style-v1.md`](docs/preferences/galgame-style-v1.md)                 | `[REFERENCE]` | Galgame 风格参考            | 早期风格调研与组件示例                                                             |
| [`docs/plans/ranxin-tools.md`](docs/plans/ranxin-tools.md)                                     | `[REFERENCE]` | ranxin-tools 子系统        | 产品定位与技术栈说明                                                              |
| [`docs/plans/todo-control-app.md`](docs/plans/todo-control-app.md)                             | `[REFERENCE]` | ranxin-control 子系统      | Control App 工程蓝图（已落地为 ranxin-control）                                   |
| [`docs/spac/control-review-fix-spec.md`](docs/spac/control-review-fix-spec.md)                 | `[REFERENCE]` | ranxin-control 修复       | 历史问题清单与修复方案                                                             |

**强制阅读触发器：**

- 涉及数据库 Schema 变更 → **必须先读** [`docs/standards/database-migrations.md`](docs/standards/database-migrations.md)

- 编写/修改 Dockerfile 或 docker-compose → **必须先读** [`docs/standards/docker架构标准.md`](docs/standards/docker架构标准.md)

- 修改网关路由或新增子系统入口 → **必须先读** [`docs/standards/architecture.md`](docs/standards/architecture.md)

- 涉及任何凭证/密码/API Key/JWT Secret/`.env`/`.env.enc`/`env_file` → **必须先读** [`docs/standards/secrets-management.md`](docs/standards/secrets-management.md)

- 新建/重构后端或前端项目（模块结构、目录组织、技术栈选型）→ **必须先读** [`docs/standards/backend-frontend-structure.md`](docs/standards/backend-frontend-structure.md)

- 涉及登录/账号/JWT/鉴权中间件/token 校验/用户管理 → **必须先读** [`docs/standards/unified-auth.md`](docs/standards/unified-auth.md)

- 新增子系统接入统一鉴权 → **必须先读** [`docs/standards/unified-auth.md`](docs/standards/unified-auth.md) [§7](docs/standards/unified-auth.md)（接入 SOP）

- 新增/修改 MCP 服务 → **必须先读** [`docs/standards/mcp-service.md`](docs/standards/mcp-service.md)（三层校验避坑：Origin / Host / outputSchema）

- 新建 Vue 3 前端项目 → **推荐先读** [`docs/preferences/frontend.md`](docs/preferences/frontend.md)

***

## 🚫 Prime Directives (绝对红线)

> 使用 `[NEVER]` / `[ALWAYS]` / `[PROHIBITED]` 强制约束。违反任意一条即视为架构退化，必须立即回滚。

### 架构层 (Architecture)

1. **\[NEVER]** **绝对禁止**在 Host Nginx 或 Gateway 层写入业务级路由（如 `/api`、`/ws`）。网关只负责基于域名的分发（`domain -> project-entry`）。详见 [`architecture.md`](docs/standards/architecture.md) [§3.1-3.4\`](docs/standards/architecture.md)（完整四层架构契约）。
2. **\[NEVER]** Gateway 不得感知服务细节，不得直接代理到具体服务容器，不得配置路径级规则。
3. **\[ALWAYS]** Project Entry 是**唯一**了解服务内部结构的层，负责 `/api`、`/ws`、`/mcp` 等内部路由编排。
4. **\[ALWAYS]** Internal Services 不直接暴露公网，只通过 Entry 层访问。

### Docker / 编排层 (Container)

1. **\[PROHIBITED]** **严禁**在 Dockerfile 中使用 `COPY --from=xxx` 提取其他并发构建容器的产物（竞态崩溃）。前端必须自带轻量 Web Server 独立运行。详见 [`docker架构标准.md`](docs/standards/docker架构标准.md) [§1](docs/standards/docker架构标准.md)。
2. **\[ALWAYS]** 所有子系统的 `docker-compose.yaml` **必须**挂载到全局网桥 `ranxin-network`（`external: true`）。
3. **\[ALWAYS]** 内部服务**统一暴露 80 端口**，不配置 HTTPS（SSL 由最外层 Host Nginx 终结）。
4. **\[ALWAYS]** 后端依赖数据库等状态服务时，**必须**使用 `depends_on` + `condition: service_healthy`。
5. **\[ALWAYS]** 多阶段构建中，**每个** `FROM` 阶段都必须重新替换 apt 镜像源（不能假设继承）。
6. **\[NEVER]** `docker-compose.yaml` 中严禁硬编码 API Key / 数据库密码；必须通过 `.env` 注入。**本仓库不使用** **`.env.example`**——新子系统/新变量的模板直接以 `.env.enc`（AES-256-GCM 加密）作为唯一入库凭证参照，部署人用 `npm run env:unlock -- <密码>`（底层 [`scripts/env-vault.js`](scripts/env-vault.js)）解密获得 `.env`。详见 [`secrets-management.md`](docs/standards/secrets-management.md) [§5](docs/standards/secrets-management.md)。
7. **\[NEVER]** `.env` 中端口等有默认值的变量**绝对禁止**写成 `PORT=`（留空），会被解析为空字符串触发 Panic；不使用就**整行删除**。详见 [`secrets-management.md`](docs/standards/secrets-management.md) [§5.3](docs/standards/secrets-management.md)。

### 数据层 (Data)

1. **\[PROHIBITED]** **严禁**在业务子系统中硬编码 Schema 初始化 SQL。所有 DDL **必须**以版本化脚本形式集中在 `ranxin-data/migrations/` 下，由 DB-Admin 审计后统一发布。详见 [`database-migrations.md`](docs/standards/database-migrations.md)。
2. **\[NEVER]** **严禁**业务服务跨库 JOIN。跨项目数据交互必须通过所属项目接口或 MQ 异步同步。
3. **\[ALWAYS]** 业务服务数据库账号遵循**最小特权**原则，仅授予所属库的 `SELECT/INSERT/UPDATE/DELETE`，禁止 `DDL/CREATE/DROP`。
4. **\[ALWAYS]** Migration 脚本必须**幂等**（`IF NOT EXISTS` / `ON CONFLICT DO NOTHING`），**不可破坏性变更**（禁止直接 `DROP COLUMN/TABLE`）。
5. **\[ALWAYS]** 新增 migration 文件后**必须**在 `ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS` 常量中注册，否则不会自动应用。
6. **\[NEVER]** 凭证（`.env`、密码）严禁入库或提交 Git；DB-Admin 的 `db_password` 必须 AES-256-GCM 加密存储；`.env.enc` 的 AES 加密密钥**不在任何** **`.env`** **文件中**，由部署人离线持有（`DB_ADMIN_AES_KEY` 例外，本身是凭证放在 `ranxin-data/.env` 里）。详见 [`secrets-management.md`](docs/standards/secrets-management.md) [§3.2](docs/standards/secrets-management.md)。
7. **\[ALWAYS]** 高风险 SQL（`DROP`/`TRUNCATE`/`ALTER`）必须被 SqlGuard 拦截；导入场景放宽至允许 `CREATE/INSERT/UPDATE/DELETE`，但 `DROP/TRUNCATE/ALTER` 仍拦截。SQL 终端场景更严格（`DELETE/INSERT/UPDATE` 也一律拦截），详见 [`architecture.md`](docs/standards/architecture.md) [§8.6](docs/standards/architecture.md)。
8. **\[ALWAYS]** 数据导入必须全程事务保护，失败全量回滚；导出必须流式写入（Anti-OOM）；导入/导出**必须走异步 Job Queue**，禁止大文件同步处理（详见 [`architecture.md`](docs/standards/architecture.md) [§8.3 D6](docs/standards/architecture.md)）。

### 安全 / 鉴权层 (Security)

1. **\[ALWAYS]** 所有控制界面（ranxin-control / ranxin-data DB-Admin）**必须**鉴权，`/api/auth/me` 校验 Cookie 中的 JWT。
2. **\[ALWAYS]** 密码比较**必须**使用 `subtle::ConstantTimeEq` 恒定时间比较，禁止直接 `==`。
3. **\[ALWAYS]** 登录接口**必须**限流（IP + 用户名），防止暴力枚举；超限返回 `429 TooManyRequests`。
4. **\[ALWAYS]** Gateway 配置 apply/rollback **必须**事务化：DB 放入事务 + 文件先写 temp → `nginx -t` → rename。
5. **\[ALWAYS]** 项目生命周期状态**仅在** Gateway apply 成功后更新；apply 失败必须回滚为 offline。
6. **\[NEVER]** **严禁**使用 `window.confirm` 进行关键操作确认，必须使用自定义或 UI 库的 Dialog 组件。
7. **\[ALWAYS]** 管理面板（ranxin-control / DB-Admin）账号遵循**默认只读**原则，越权写权限视为架构退化；仅内网/堡垒机访问，不对公网暴露。详见 [`architecture.md`](docs/standards/architecture.md) [§8.3 D5 + §8.6](docs/standards/architecture.md)。
8. **\[NEVER]** 子系统**严禁**维护独立用户表或独立登录逻辑。所有子系统 `/api/auth/login` **必须**代理调用 ranxin-control 统一鉴权中心，不得查本地 DB 校验密码。详见 [`unified-auth.md`](docs/standards/unified-auth.md) [§3](docs/standards/unified-auth.md)。
9. **\[ALWAYS]** 所有子系统 `.env` 中 `JWT_SECRET` **必须**与 ranxin-control 完全一致（共享密钥本地校验 JWT 签名）；新增子系统必须同时配置 `CONTROL_URL=http://ranxin-control-server:80`。详见 [`unified-auth.md`](docs/standards/unified-auth.md) [§3.1](docs/standards/unified-auth.md)。
10. **\[ALWAYS]** 鉴权中间件**必须**豁免 `/api/health` 和 `/api/auth/*` 路径，否则登录端点循环鉴权。详见 [`unified-auth.md`](docs/standards/unified-auth.md) [§3.4](docs/standards/unified-auth.md)。
11. **\[ALWAYS]** 子系统鉴权按「鉴权策略」（默认 401，应用白名单 + 单独接口）判定：控制台必须鉴权；豁免路径用 `auth-policy.toml`（明文 TOML 配置文件，**禁止硬编码**，代码默认值必须为 `/api/health,/api/auth/` 保证登录不死锁）；如需公开某子系统（如 tools），将其 `app_name` 加入 `public_apps` 白名单；个别敏感接口用 `secured_paths` 单独强制 JWT（优先级高于应用白名单）。路径匹配规则以 `/` 或 `*` 结尾 = 前缀匹配，否则精确匹配。策略配置不含密钥，与加密凭证 `.env` 分离。详见 [`unified-auth.md`](docs/standards/unified-auth.md) [§3.6](docs/standards/unified-auth.md)。

***

## 🗺️ System Topology (子系统拓扑)

> 架构分层详见 [`architecture.md`](docs/standards/architecture.md) [§2-3\`](docs/standards/architecture.md)。下表为当前已落地的子系统清单。

| 子系统                     | 域名                             | 定位                                      | 技术栈                                     | 状态           |
| ----------------------- | ------------------------------ | --------------------------------------- | --------------------------------------- | ------------ |
| **ranxin-view**         | `ranxin.cc` / `blog.ranxin.cc` | 视觉展示舱，博客与看板娘                            | Rust + Vite/React                       | ✅ 运行         |
| **ranxin-agent-memory** | `memory.ranxin.cc`             | 记忆中枢，归档日常碎片输入                           | Python (MCP) + Vite/React               | ✅ 运行         |
| **ranxin-tools**        | `tools.ranxin.cc`              | 效率工具百宝箱，插件化工具平台                         | Vue 3 + Rust/Axum                       | ✅ 运行         |
| **ranxin-data**         | `data.ranxin.cc`               | 数据基础设施中枢（PG 多库 / migrations / DB-Admin） | PostgreSQL+pgvector + Rust/Axum + Vue 3 | ✅ 运行         |
| **ranxin-control**      | `control.ranxin.cc`            | 统一控制面（子系统注册 / Gateway 配置生成 / 生命周期管理）    | Rust/Axum + Vue 3                       | ✅ 运行         |
| **ranxin-vault**        | `vault.ranxin.cc`              | 密钥存储室，高私密凭证库                            | —                                       | 🗓️ Planning |

**架构分层约束（不可违反）：**

```text
[ Internet ] → [ Host Nginx (SSL 终止) ] → [ Ranxin Gateway (域名级分发) ] → [ Project Entry (项目级路由) ] → [ Internal Services ]
```

- Host Nginx 只知道「域名 → Gateway」

- Gateway 只知道「项目 → Entry」

- Entry 是唯一了解「服务内部结构」的层

- Internal Services 不直接暴露公网

***

## 🛠️ Workflow SOPs (标准操作流程)

> 接到高频任务时，**严格按步骤执行**，减少后续纠正成本。

### SOP 1: 新增子系统 (Adding a new subsystem)

1. 更新本文件（`AGENTS.md`）的 System Topology 表，注册新子系统。
2. 为新子系统创建独立的 Docker 环境，仅暴露内部 `80` 端口。
3. 在 Nginx Gateway 添加**纯域名级** `.conf` 路由文件（由 ranxin-control 生成，写入 `00-generated.conf`，优先级高于静态 `.conf`）。
4. 子系统的 `docker-compose.yaml` 末尾**必须**声明接入 `ranxin-network`（`external: true`）。
5. 如需数据库，在 `ranxin-data/migrations/<subsystem>/` 新增版本化 migration，并在 `BUSINESS_MIGRATIONS` 注册。
6. 后端依赖数据库时，`depends_on` 必须绑定 `condition: service_healthy`。
7. 前端必须自带轻量 Web Server（如 `nginx:alpine`）独立运行，**禁止**依赖跨容器 `COPY --from`。

### SOP 2: 数据库 Schema 变更 (Database schema changes)

> **必须先读** [`docs/standards/database-migrations.md`](docs/standards/database-migrations.md)

1. 在 `ranxin-data/migrations/<subsystem>/` 新增文件，命名 `V__<主>.<次>.<补丁>__<蛇形描述>.sql`。
2. 脚本必须**幂等**：`CREATE TABLE IF NOT EXISTS` / `ON CONFLICT DO NOTHING` / `ALTER` 前检查列是否存在。
3. **禁止**破坏性变更（`DROP COLUMN/TABLE`）；如需重构，先新增列 → 提供数据迁移脚本 → DBA 确认后下架旧对象。
4. 版本号必须大于当前最大版本号。
5. 在 `ranxin-data/server/src/db.rs` 的 `BUSINESS_MIGRATIONS` 常量中注册该文件。
6. 重新构建并重启 `ranxin-data` 服务，DB-Admin Server 启动时自动应用。
7. **严禁**在业务服务代码或 Dockerfile 中硬编码 DDL。

### SOP 3: 修改 Dockerfile / docker-compose (Container changes)

> **必须先读** [`docs/standards/docker架构标准.md`](docs/standards/docker架构标准.md)
> **若涉及** **`.env`** **/** **`env_file`** **/ 凭证** → **还须先读** [`docs/standards/secrets-management.md`](docs/standards/secrets-management.md)

1. 验证不出现 `COPY --from=<other-service>` 跨容器产物提取。
2. 验证 `ranxin-network` 已挂载（`external: true`）。
3. 验证内部服务监听 `80` 端口，无 `listen 443 ssl`。
4. 依赖状态服务时，验证 `depends_on` + `condition: service_healthy`。
5. 多阶段构建：每个 `FROM` 阶段都替换 apt 源（中科大源）。
6. 敏感信息一律走 `.env`，`docker-compose.yaml` 中零硬编码；`.env` 必须位于子系统根目录，由 `env_file: - .env` 加载。
7. 验证端口变量不写成 `PORT=`（留空），不使用就整行删除。

### SOP 4: 修改网关路由 (Gateway routing changes)

> **必须先读** [`docs/standards/architecture.md`](docs/standards/architecture.md)

1. **禁止**在 Host Nginx 或 Gateway 写入 `/api`、`/ws` 等业务路径级规则。
2. 网关路由由 ranxin-control 生成，写入 `./nginx-generated/00-generated.conf`（优先级高于静态 `.conf`）。
3. 配置变更必须事务化：DB 事务 + temp 文件 → `nginx -t` → rename。
4. apply 失败时，项目状态必须回滚为 offline。
5. 仅在 Gateway apply 成功后才更新项目生命周期状态。
6. ranxin-control 容器重启后，启动 10 秒后执行 `reconcile_pending_events` 修复卡住的 pending 事件。

### SOP 5: 新建 Vue 3 前端项目 (New frontend project)

> **推荐先读** [`docs/preferences/frontend.md`](docs/preferences/frontend.md)

1. 使用 `npx -y create-vite@latest ./ --template vue-ts` 初始化。
2. 始终使用 `<script setup lang="ts">`，**禁止** Options API。
3. 安装核心依赖：`@vueuse/core`、`vue-router@4`、`tailwindcss`、`@tailwindcss/vite`。
4. 业务逻辑封装为 `composables/useXxx.ts`，优先复用 VueUse 已有 composable。
5. 优先使用 Tailwind 工具类，复杂重复样式可用 `@apply`。
6. 路由前缀**禁止**与 Vite 静态输出目录 `/assets/` 冲突（会触发 403）。
7. 如为 Galgame 风格，参照 [`docs/preferences/galgame-style.md`](docs/preferences/galgame-style.md) 引入设计 Token 与组件。

### SOP 6: 新增 API 端点 (New API endpoint)

1. 后端模块遵循 `model-service-handler` 三层结构。
2. Axum 路由使用显式函数注册（在 `mod.rs` 中）。
3. 鉴权中间件使用内部路径（如 `/health` 而非 `/api/health`），路由通过 `nest()` 挂载到 `/api` 下。
4. 所有数据通过 API 获取，**禁止**使用 localStorage。
5. API 端点统一 `/api/` 前缀。
6. 关键操作必须记录审计日志（含 SQL 查询与导出操作）。

### SOP 7: 凭证与环境变量变更 (Secrets / .env changes)

> **必须先读** [`docs/standards/secrets-management.md`](docs/standards/secrets-management.md)

**工具命令（根目录** **`package.json`，跨平台，已替代旧版** **`env.sh`）：**

| 命令                           | 作用                                                    |
| ---------------------------- | ----------------------------------------------------- |
| `npm run env:lock -- <密码>`   | 扫描所有微服务 `.env`，AES-256-GCM 加密为 `.env.enc` 入库          |
| `npm run env:unlock -- <密码>` | 解密所有 `.env.enc` 还原为 `.env`（部署人离线操作）                   |
| `npm run env:rm`             | 删除所有明文 `.env`（保留 `.env.enc`），默认二次确认；加 `-- --yes` 跳过确认 |

> 底层实现为 [`scripts/env-vault.js`](scripts/env-vault.js)，也可直接 `node scripts/env-vault.js <lock|unlock|rm> [参数]` 调用。

1. **定位 SSOT**：PG 业务账号凭证定义在 `ranxin-data/.env`，业务子系统通过 `DATABASE_URL` 内嵌消费；修改时两边必须同步。
2. `.env` 明文文件**严禁入库**，由 `.gitignore` 排除；只有 `.env.enc`（AES-256-GCM 加密）可入库。
3. **禁止创建** **`.env.example`**。新增子系统或新增环境变量时，直接在子系统根目录维护 `.env`，用 `npm run env:lock -- <密码>` 加密生成 `.env.enc` 并入库；他人用 `npm run env:unlock -- <密码>` 解密获得最新 `.env` 作为模板参照。
4. `.env` 必须位于**子系统根目录**（与 `docker-compose.yaml` 同级），由 `env_file: - .env` 加载。
5. 新增 PG 业务账号时：在 `ranxin-data/.env` 追加 `XXX_DB_USER/PASSWORD`，修改 `init-databases.sh` 创建角色并授权。
6. 修改 PG 业务账号密码时：同步更新 `ranxin-data/.env.enc` 与业务子系统 `.env.enc`，清空 `pgdata-data` 卷重新初始化（或手动 `ALTER ROLE`）。
7. `docker-compose.yaml` 中**严禁**硬编码任何密码/Key/Secret；`environment:` 块仅声明非敏感运行时变量。
8. 端口等有默认值的变量，不使用就**整行删除** `.env` 中的该行，**绝对禁止**写成 `PORT=`（留空触发 Panic）。

### SOP 8: 新增 MCP 服务 (Adding an MCP service)

> **必须先读** [`docs/standards/mcp-service.md`](docs/standards/mcp-service.md)

1. 创建 `<subsystem>/mcp-<name>/` 独立 crate（rmcp + axum），定义 `config.rs` / `tools.rs` / `client.rs`（**不再需要** **`context.rs`**）。
2. 工具返回类型**统一用普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装），走 `IntoContents` 生成 text `content`，客户端才能正常渲染。**禁止** `Json<String>`（outputSchema 根为 string → panic 400）；也**不要**用 `Json<TextResult>` 包装文本（只进 `structuredContent`，Trae 等客户端渲染成空 `[]`）。详见 Lessons Learned #21/#22。
3. **三层校验缺一不可**：`MCP_ALLOWED_ORIGINS` 非浏览器直连留空关闭；`MCP_ALLOWED_HOSTS` **必须**放行公网域名（rmcp 默认只放行 localhost → 403）。
4. 鉴权用统一 API Key：**禁止用** **`task_local`** **透传**（rmcp `StreamableHttpService` 执行工具时会 spawn 新 task，task\_local 在新 task 中 `try_with` 返回 `Err` → 写操作 401，详见 Lessons Learned #23）。正确做法：API Key 作为 `BackendClient` 字段，从环境变量 `MCP_API_KEY` 启动时一次性读取，所有请求自动附带 `X-API-Key` 头。MCP 自身不直连数据库。
5. Docker 独立容器监听 `80`，挂 `ranxin-network`；依赖后端时 `depends_on` + `condition: service_healthy`。
6. Entry Nginx 增加 `/mcp/` location 反代（`proxy_buffering off` + `proxy_read_timeout 300s`，SSE 禁缓冲）。
7. **同步 ranxin-control 接入示例**：`ApiKeys.vue` 的 `MCP_TARGETS` 数组必须追加本 MCP 条目（端点/serverName/headers），使 API Key 管理端可一键生成该服务的 mcpServers JSON。
8. 新增环境变量在 `.env` 维护后用 `npm run env:lock -- <密码>` 更新 `.env.enc`；本地 `cargo check` 通过后提交推送。
9. 更新 `AGENTS.md` System Topology 表与 Standards Compliance Matrix。

***

## 🧠 Lessons Learned (经验教训)

> 以下为历史踩坑总结，遇到类似场景时**必须**规避。
>
> **\[AUTO-REGISTRATION]** 本表为**自登记日志**。当你在本次会话中发现以下任一情况时，**必须**在完成任务前追加一行新记录到表格末尾（编号自增），不可遗漏：
>
> - 排错耗时 > 10 分钟才定位根因的问题
>
> - 违反直觉的 API 行为、库的隐式陷阱、环境差异导致的崩溃
>
> - 用户主动指出的错误或纠正过你 2 次以上的点
>
> - 触发 `Panic` / `崩溃` / `403` / `409` / `数据不一致` 等非预期运行时状态
>
> **登记格式**：`| <自增编号> | <一句话根因，含具体技术名词> | <一句话规避方式，可操作> |`
> **登记原则**：根因优先于现象；规避方式必须可执行（不要写"注意一下"这种空话）。若该教训属于架构级红线，登记后还须同步升级到 Prime Directives。

| #  | 教训                                                                                                                                                                                                                                                                                                                                                                                                        | 规避方式                                                                                                                                                                                                                                              |
| -- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1  | Backend cargo check 在沙箱可能因 DLL 缺失失败                                                                                                                                                                                                                                                                                                                                                                       | 需在本地重新编译验证                                                                                                                                                                                                                                        |
| 2  | koa-connect wrapper 导致 ctx 泄漏                                                                                                                                                                                                                                                                                                                                                                             | 必须使用原生中间件实现                                                                                                                                                                                                                                       |
| 3  | Nginx gateway 必须包含所有域名级 conf 文件                                                                                                                                                                                                                                                                                                                                                                           | 否则触发路由错误                                                                                                                                                                                                                                          |
| 4  | Vue Router 路由前缀禁止与 `/assets/` 冲突                                                                                                                                                                                                                                                                                                                                                                          | DB-Admin 已改用 `asset-center` 规避                                                                                                                                                                                                                    |
| 5  | 远程服务器 SSH 别名 `ranxin`，路径 `~/project/ranxin`                                                                                                                                                                                                                                                                                                                                                               | 远程代码只允许拉取与执行，禁止本地修改                                                                                                                                                                                                                               |
| 6  | Runtime Docker 镜像需要 `libssl3`                                                                                                                                                                                                                                                                                                                                                                             | sqlx native-tls 依赖，缺失会启动失败                                                                                                                                                                                                                        |
| 7  | Dockerfile 必须包含 `docker-buildx-plugin`                                                                                                                                                                                                                                                                                                                                                                    | 否则 BuildKit 不生效，可能触发 Docker Hub 限流                                                                                                                                                                                                                |
| 8  | 重启 ranxin-control 容器会杀掉 pending 生命周期任务                                                                                                                                                                                                                                                                                                                                                                    | 启动后 `reconcile_pending_events` 修复                                                                                                                                                                                                                 |
| 9  | 鉴权中间件使用内部路径                                                                                                                                                                                                                                                                                                                                                                                               | 路由 `nest()` 到 `/api` 后，内部用 `/health`                                                                                                                                                                                                              |
| 10 | 关键操作禁止 `window.confirm`                                                                                                                                                                                                                                                                                                                                                                                   | 必须使用自定义或 UI 库 Dialog                                                                                                                                                                                                                              |
| 11 | 跨 compose 项目的业务服务无法 `depends_on` 另一个项目的状态服务，PG 不可达时 `sqlx::Pool::connect().expect()` 直接 panic 导致健康检查失败                                                                                                                                                                                                                                                                                                    | 业务服务 `init_pool`/`ensure_admin` 必须带 60 次重试（每次 1s），等待 PG 可达且 migration 表已创建                                                                                                                                                                        |
| 12 | actix-web 不直接依赖 tokio，使用 `tokio::time::sleep` 触发 `unresolved module tokio` 编译错误                                                                                                                                                                                                                                                                                                                           | actix-web 项目用 `actix_web::rt::time::sleep`；axum 项目用 `tokio::time::sleep`（Cargo.toml 已有 tokio 依赖）                                                                                                                                                  |
| 13 | 跨 compose 项目共享 external network 时，业务子系统 .env 的 `DATABASE_URL` 用 service name `postgres-data` 无法 DNS 解析 → `init_pool` 重试 60 次后 `panic!()` → 容器直接退出，compose 报 `dependency failed to start`（不是 `is unhealthy`）                                                                                                                                                                                               | 跨 compose 项目必须用 PG 容器的 `container_name` `ranxin-postgres-data` 作为 host；只有 ranxin-data 项目内部可用 service name `postgres-data`                                                                                                                         |
| 14 | `ranxin-data/.env` 缺失 `DATABASE_URL` 变量，但 [config.rs](file:///d:/MY-Project/ranxin/ranxin-data/server/src/config.rs) `env::var("DATABASE_URL").expect()` 启动立即 panic，容器退出 → 同样报 `dependency failed to start`                                                                                                                                                                                               | 子系统 .env 必须显式列出 config.rs / from\_env() 引用的所有变量，禁止仅靠 docker-compose 注释承诺「由 .env 注入」                                                                                                                                                               |
| 15 | `init-databases.sh` 是 PG 镜像 entrypoint 脚本（`/docker-entrypoint-initdb.d/`），**只在 pgdata-data 卷首次初始化时执行一次**。生产卷在 init 脚本新增 `db_ranxin_view` 库 / `view_app` / `control_app` 角色之前就已初始化，导致这些库和角色从未被创建。PG 对不存在的角色统一报 `password authentication failed`（防枚举），误导排查方向为密码问题                                                                                                                                           | DB-Admin Server 启动时必须用 superuser 幂等自愈检查（`ensure_business_databases_and_roles`），补齐缺失的业务库/角色/权限，不能依赖 init 脚本会在旧卷上重新执行                                                                                                                               |
| 16 | `split_sql_statements` 按分号拆分 SQL，不处理 PostgreSQL dollar-quoted string（`$$ ... $$`），导致包含触发器函数（`CREATE FUNCTION ... AS $$ BEGIN ... END; $$`）的 migration 被错误截断，报 `unterminated dollar-quoted string`                                                                                                                                                                                                         | SQL 拆分函数必须实现字符级状态机识别 `$tag$ ... $tag$` 区域，dollar-quoted 内的分号不作为语句分隔符；或直接用 `sqlx::raw_sql()` 执行完整脚本                                                                                                                                                |
| 17 | `ranxin-data/.env` 缺失 `POSTGRES_PASSWORD` 时，PG 镜像 entrypoint 仍可启动（使用 trust auth），但 `init-databases.sh` 中的 `psql --username "$POSTGRES_USER"` 不会认证失败，导致业务库 migration **静默跳过**（无 panic、无 error，仅 WARN），最终库存在但无表                                                                                                                                                                                             | `.env` 必须显式设置 `POSTGRES_PASSWORD`；DB-Admin Server 启动时的 `migrate_business_databases()` 会幂等补齐，但不能依赖它作为唯一保障——init 脚本失败时应 `set -e` 立即中止                                                                                                               |
| 18 | `DB_ADMIN_AES_KEY` 注释声称 `ranxin_aes_key_32bytes_padding!!!` 是 32 字节，但实际是 **33 字节**（三个 `!` 多一个），base64 解码后传给 `Aes256Gcm::new_from_slice` 报 `AES key must be 32 bytes, got 33`（CRYPTO\_ERROR 500），导致 `/api/assets/:id/tables` 解密 db\_password 时崩溃                                                                                                                                                           | AES-256-GCM 密钥必须**严格 32 字节**，生成时用 `openssl rand -base64 32` 或显式校验字节长度，禁止靠"看起来像32字节"的变量名/注释自证；改 key 后需同步 `.env.enc`                                                                                                                                |
| 19 | 曾按旧规则「开源项目须提供 `.env.example`」创建了 `.env.example`，但本仓库约定只有 `.env.enc` 是唯一入库凭证；且 `env-vault.js lock`（`npm run env:lock`）会把 `.env.example` 一并误加密成 `.env.example.enc`（示例模板不应加密）                                                                                                                                                                                                                                | **禁止创建** **`.env.example`**；新增变量直接在 `.env` 维护，用 `npm run env:lock -- <密码>` 生成 `.env.enc` 入库，`npm run env:unlock -- <密码>` 解密即得最新模板（已同步到 SOP 7 与 Prime Directive #10）                                                                               |
| 20 | rmcp `StreamableHttpServerConfig::default()` 的 `allowed_hosts` 默认仅 `["localhost","127.0.0.1","::1"]`，公网经 Nginx `Host $host` 代理进来的 Host（如 `ranxin.cc`）不在白名单，Streamable HTTP tower 中间件直接返回 403 `Forbidden: Host header is not allowed`（防 DNS rebinding）                                                                                                                                                     | 接入 rmcp Streamable HTTP 的 MCP 服务必须用 `StreamableHttpServerConfig::default().with_allowed_hosts([...])` 显式放行公网域名（经 `MCP_ALLOWED_HOSTS` 注入），不能只配 `allowed_origins`（Origin 与 Host 是两层独立校验）                                                            |
| 21 | rmcp `#[tool]` 宏要求工具返回类型派生 `outputSchema` 根类型必须为 `object`；`Result<Json<String>, String>` 会生成 `{"type":"string"}` 非法 schema，rmcp 在 initialize/注册时直接 panic（日志 `Invalid output schema ... root type 'object', but found 'string'`），客户端收到 400                                                                                                                                                                 | 工具返回类型**禁止直接** **`Json<String>`**（根类型为 string → panic）。正确做法是返回**普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装）：此时 rmcp 不生成 outputSchema（无 panic），且走 `IntoContents` 生成 text `content`，客户端可正常渲染（详见 #22）                         |
| 22 | rmcp 工具返回 `Json<TextResult>`（object 根类型，outputSchema 合法）时，rmcp 会把结果放进 `structuredContent` 字段而 `content` 为空；部分客户端（如 Trae）只渲染 text `content`，导致工具调用成功但**所有结果显示为空** **`[]`**，功能看似不可用                                                                                                                                                                                                                         | MCP 工具统一返回**普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装），走 `IntoContents` 生成 text `content`；不要用 `Json<T>` 包装文本。outputSchema 留空即可（MCP 规范不强制要求 outputSchema 存在）                                                               |
| 23 | 在 axum middleware 中用 `tokio::task_local!`（如 `API_KEY`）注入请求级上下文，依赖该上下文的**读操作**能正常工作，但**写操作**（POST/PUT/DELETE）间歇性返回 401。根因：rmcp `StreamableHttpService` 执行工具时会 `tokio::spawn` 新 task，task\_local 只在设置它的 task 及其子 task 中可见，rmcp 内部 spawn 的 task **不是** middleware task 的子 task，`try_with` 返回 `Err` → `unwrap_or_default()` 得到空串 → 请求未带 `X-API-Key` 头 → 后端 401。读操作偶发正常是因为 rmcp 某些路径在原 task 内同步执行              | MCP 服务**禁止用** **`task_local`** **传递请求级凭证**。需要全请求可用的字段（如 API Key、Client Name）应存入 `BackendClient` 字段，从环境变量（如 `MCP_API_KEY`）启动时一次性读取，让 rmcp spawn 的任意 task 都能通过 `self.client.api_key` 访问。axum middleware 只保留无状态校验（如 Origin 白名单）                      |
| 24 | 业务数据写入成功但接口返回 500：`doc_audit_logs.description` 列定义为 `TEXT NOT NULL DEFAULT ''`，SQL INSERT 中**显式绑定 NULL**（`Option<&str>` 为 `None`）时 DEFAULT 不生效，直接违反 NOT NULL 约束。规律极具迷惑性——传 `Some("描述")` 的 delete/rollback 正常，传 `None` 的 create/update/restore 全 500，且主数据已落库（审计 INSERT 在主写入之后）。排障还被 MCP 客户端掩盖：服务端错误体是 `{"error": ...}`（actix AppError），客户端只读 `json["detail"]`（FastAPI 风格）→ 错误信息为空，只见"服务端错误: 500"           | 对 `NOT NULL DEFAULT` 列，Rust 侧 `Option` 参数绑定时一律 `unwrap_or(默认值)`，禁止把 SQL NULL 显式绑到 NOT NULL 列；跨服务错误体解析同时兼容 `detail`/`error` 字段。排障优先看服务端日志的 `DB error` 行，客户端报错可能被字段名不匹配吞掉                                                                           |
| 25 | MCP 客户端（TRAE 0.1.51）连接成功后过一段时间或服务端容器重建后，所有工具调用永久失败（日志 `POST /mcp/ 404 "Session not found"`），且 run\_mcp 包装层把成功响解析成空 `[]`。根因有二：① rmcp `LocalSessionManager` 默认 `keep_alive=300s` 空闲即销毁会话，容器重建也会清空全部内存会话；TRAE 收到 404 后**不按 MCP 规范重新 initialize**，一直复用缓存的旧 `Mcp-Session-Id` → 永久 404。② rmcp 有状态模式的 SSE 响应以 priming 空事件开头（`data:` + `id: 0/N` + `retry: 3000`），TRAE 解析器取首个事件为响应 → 空 `[]`                       | 面向 TRAE 等不规范客户端的 MCP 服务，一律用 `StreamableHttpServerConfig::default().with_stateful_mode(false).with_json_response(true)`：无状态模式**完全忽略** `Mcp-Session-Id` 头（旧 id 无害），POST 直接返回 `application/json`（无 SSE framing），两个问题同时根治；不需要 GET 推送流/断线续传的简单工具服务无副作用 |
| 26 | 共享 external network（`ranxin-network`）上，各子系统 compose 的**服务名别名会跨项目泄漏**：多个子系统都有名为 `server` 的服务，Docker DNS 对 `server` 返回 4 个 IP 轮询。ranxin-agent-memory 的 mcp-rust 用 `MCP_SERVER_URL=http://server:80` 调后端，约 75% 请求打到 ranxinview/tools/control 的 server 容器，Axum 默认 404 空 body → reqwest `.json()` 报 `error decoding response body`，MCP 所有工具统一返回「JSON 解析错误」（读 + 写全挂，与 #13 同根源但表现形式不同：#13 是解析失败，本条是解析到**错误的后端**） | 同一共享网桥上任何容器间互调（MCP → 后端、后端 → DB、nginx upstream 等）**一律用** **`container_name`**（如 `http://ranxin-agent-memory-server:80`），禁止用裸 compose 服务名；排障时用 `docker network inspect ranxin-network` + 容器内 `socket.gethostbyname_ex('server')` 验证别名是否被污染         |
| 27 | agent-memory 的 `db_upsert_project_memory` 函数签名带默认参数 `project_name="default"`，调用方 `upsert_project_document` 只传 `project_id` 未传名字 → **所有项目**的文档分块落库时 `project_name` 列全写成 `'default'`（schema 本身也是 `NOT NULL DEFAULT 'default'`，双重兜底掩盖了漏传）。症状：`GET /api/memories?project_name=default` 列出全部项目的分块（跨项目泄漏），但搜索功能正常（走 `project_id` 过滤优先级更高），极具迷惑性                                                                 | 关联对象（project\_id 等）与冗余名字字段（project\_name）成对出现时，**禁止依赖函数默认值填充名字字段**——调用方必须显式传真实值，或干脆不在冗余列存名字只存外键；新表设计优先「外键为主、名字列仅作展示冗余且由同一处代码填充」                                                                                                                   |
| 28 | 自研 Gilbert 图片混淆采用「曲线序↔光栅序」置换（`out[i]=in[perm[i]]`），与通用在线工具（小番茄混淆 xiaofanqiehunxiao.com）的「沿曲线黄金比例循环移位」（`L=round((√5-1)/2·n)`，enc: `out[perm[(s+L)%n]]=in[perm[s]]`）语义不同——自混淆自解完全正常（自洽掩盖问题），但与通用格式互不解，用户拿通用混淆图实测才暴露 | 实现「业界惯例」类可逆算法（混淆/编码/序列化）前，必须先逆向主流实现的**精确语义**（置换方向、偏移量、起点、字节序），不能因为复用了同源曲线库就假定输出格式兼容；用对方源码提取的参考实现做逐像素/逐字节等价性离线验证后再落地 |
| 29 | 拖放上传区的 `dragover` 中加 `dataTransfer.types.includes('Files')` 过滤"仅响应文件拖入"，把 ranxin 工具坞的自定义 MIME 来源（剪切板暂存盘 `application/x-ranxin-clipboard-tray`、参考图库 `application/x-ranxin-reference-image`）全部拦截——这些来源的 types 不含 `Files`，dragover 不 `preventDefault` → `drop` 事件永不触发，剪贴板拖图上传静默失效 | drop 目标区的 `dragover` **必须无条件 `preventDefault`**（内部互斥用自有状态守卫，如 `draggingIdx !== null` 直接 return），**禁止按 `dataTransfer.types` 白名单过滤来源**；能否提取图片统一交给 `extractImagesFromDrop` 提取器判断（其内部按 MIME 优先级依次回退），dragover 层不做来源假设 |
| 30 | actix-web 在同一个 `web::scope("/api")` 下注册了 `web::scope("")`（file 模块：内部嵌套 /files、/upload、/export 子 scope），后续新增的 `scope("/photos")` 各端点全部 404（空 body，非 AppError JSON）——空前缀 scope 匹配 `/api` 下任意 tail，内部未命中即 404 终止且不回溯后续 service；`/api/health`、`/api/categories` 等注册在它之前的路由全部正常，极具迷惑性（`cargo check` 通过、二进制含新代码符号，唯独运行时路由表没有新 scope） | **禁止在业务路由聚合处使用空前缀 `web::scope("")`**（file 模块改为显式 `/files`、`/upload`、`/export` 前缀并列注册）；新增 scope 必须注册在一切通配/空前缀 scope **之前**；新模块路由必须配套 actix `test::init_service` 冒烟测试（如 `tests/route_smoke.rs`，断言非 404）进 CI，禁止只靠 `cargo check` 认为路由存在 |
| 31 | MCP 工具以 base64 参数传输大文件（照片 3.1MB → ~78 万字符 → 远超 AI 客户端单次读取 256KB 与参数 token 上限），AI 被迫多轮压缩图片降质（1200px→1000px→900px）+ 反复试错烧掉大量上下文。提供两步直传工具后在描述中标注 base64 工具为「【兜底】」试图引导——AI 仍无视标注直接选 base64（倾向「一次调用完成」，且不会意识到自己能用命令执行工具 curl 直传），问题依旧 | **大文件禁止经 LLM 上下文传输，且「描述引导」不可靠——必须直接把违规工具从 MCP 工具集中移除**（AI 只会使用列表里存在的工具，别无选择才会走正确路径）：MCP 上传类能力只暴露两步直传（①`create_*_upload` 颁发 COS 预签名 PUT URL + cos_key；②AI 用命令执行工具 `curl --data-binary @本地文件` 直传；③`register_*` 注册）；base64 上传保留为 HTTP 端点供管理端使用，但不注册为 MCP 工具。工具描述中的优先级标注仅是辅助，不能作为唯一防线 |
| 32 | `cos_url`（含域名的完整 URL）被当作业务数据写进多张图片表，域名切换后历史数据与新数据域名混用；同时 COS 自定义域名证书手动绑定、无自动续期（Let's Encrypt，2026-10-01 到期），过期后该 host 全部 TLS 失败（curl 报 `SEC_E_CERT_EXPIRED`，易被误判为"签名过期"），而对象本身 `curl -k` 仍 200 | 公网图片 URL 一律由 `cos_key` + 配置在读写层推导（`AppState::cos_object_url` / `apply_cos_url(s)`），禁止把域名写进数据库或信任客户端传入的 `cos_url`；域名/证书变更只改配置。COS 自定义域名应走 CDN 托管证书或纳入到期监控，不能依赖手动 90 天续期 |
| 33 | `ranxin-data` 的 `BUSINESS_MIGRATIONS` 没有版本表，DB-Admin 每次启动都会把列表内所有 migration 重放一遍；若在其中写带固定域名的 `UPDATE` 数据迁移，每次重启都会把数据"改回"旧域名 | 数据迁移（尤其包含环境相关常量）不要放进自动重放列表；派生数据交给代码在读写层从 SSOT 生成，DDL 迁移只做幂等结构变更 |
***

## 📌 文件维护守则

- 本文件是**活文档**，发现 AI 反复在同一个地方犯错时，立即将该规则升级到 Prime Directives。

- 结构化优先于长篇大论：用 Markdown 层级、加粗、列表、表格表达。

- 核心指令词（`NEVER` / `ALWAYS` / `PROHIBITED`）使用英文，业务逻辑解释可用中文。

- 新增子系统、新增规范文档时，同步更新 Standards Compliance Matrix。

- **\[AUTO-REGISTRATION]** Lessons Learned 表为自登记日志，遇到新问题**必须**追加，不得遗漏（详见该章节的登记触发器与格式要求）。

