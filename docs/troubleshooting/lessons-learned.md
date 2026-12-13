# 历史排障经验

本页承接 2026-10-26 从根 `AGENTS.md` 移出的经验，按问题检索，不默认加载到每个任务。

## 使用范围与证据状态

- 原记录 1–33 保留编号和历史描述，只修复本机绝对链接、过时规则编号引用及列对齐空白；这些描述是历史排障记录，本轮未逐项重现，不作为当前实现已验证的证明。
- 当前约束以 [根规则](../../AGENTS.md)和 [领域标准](../standards/architecture.md)为准；旧记录中的全局化表述不能覆盖现行适用范围。
- 重点复核：#7 的 buildx 是构建环境问题，不要求所有应用镜像安装它；#17 的 PG trust 条件须核实，不能从“缺少密码”推导必然启用 trust。
- #23 的 task-local 上下文不会因 `tokio::spawn` 自动继承；服务身份与调用者身份必须分开，见 [MCP 规范](../standards/mcp-service.md)。
- #25 仅描述 TRAE 0.1.51 的兼容问题；#29 仅针对本仓库支持自定义图片 MIME 的拖放目标，不能推导所有页面无条件接管拖放。

| 排查主题 | 历史编号 | 当前规则入口 |
| --- | --- | --- |
| 容器、网络、启动与构建 | 1、3、5–8、11–15、17、26、36–37 | [Docker](../standards/docker架构标准.md) |
| 迁移、数据完整性与 SQL | 16、24、27、33 | [数据库迁移](../standards/database-migrations.md) |
| 凭证与加密 | 18、19 | [凭证管理](../standards/secrets-management.md) |
| MCP 与客户端兼容 | 20–23、25、31 | [MCP](../standards/mcp-service.md) |
| 前端、路由与媒体 | 2、4、9、10、28–30、32 | [结构规范](../standards/backend-frontend-structure.md) |
| AI 规则加载 | 34 | [规则编写指南](../guides/how-to-write-ai-rules.md) |

## 登记要求

仅登记已定位根因且具有复用价值的问题。先搜索相同根因，再新增或补充现有记录；写明模块/版本、可核查证据、可执行规避方式。正常 401/403、预期冲突和未经验证的猜测无需登记。需要升级为长期约束时，更新对应领域标准，根文件只保留必要摘要。

## 历史记录

| # | 历史根因描述 | 当时的规避方式 |
| --- | --- | --- |
| 1  | Backend cargo check 在沙箱可能因 DLL 缺失失败 | 需在本地重新编译验证 |
| 2  | koa-connect wrapper 导致 ctx 泄漏 | 必须使用原生中间件实现 |
| 3  | Nginx gateway 必须包含所有域名级 conf 文件 | 否则触发路由错误 |
| 4  | Vue Router 路由前缀禁止与 `/assets/` 冲突 | DB-Admin 已改用 `asset-center` 规避 |
| 5  | 远程服务器 SSH 别名 `ranxin`，路径 `~/project/ranxin` | 远程代码只允许拉取与执行，禁止本地修改 |
| 6  | Runtime Docker 镜像需要 `libssl3` | sqlx native-tls 依赖，缺失会启动失败 |
| 7  | Dockerfile 必须包含 `docker-buildx-plugin` | 否则 BuildKit 不生效，可能触发 Docker Hub 限流 |
| 8  | 重启 ranxin-control 容器会杀掉 pending 生命周期任务 | 启动后 `reconcile_pending_events` 修复 |
| 9  | 鉴权中间件使用内部路径 | 路由 `nest()` 到 `/api` 后，内部用 `/health` |
| 10 | 关键操作禁止 `window.confirm` | 必须使用自定义或 UI 库 Dialog |
| 11 | 跨 compose 项目的业务服务无法 `depends_on` 另一个项目的状态服务，PG 不可达时 `sqlx::Pool::connect().expect()` 直接 panic 导致健康检查失败 | 业务服务 `init_pool`/`ensure_admin` 必须带 60 次重试（每次 1s），等待 PG 可达且 migration 表已创建 |
| 12 | actix-web 不直接依赖 tokio，使用 `tokio::time::sleep` 触发 `unresolved module tokio` 编译错误 | actix-web 项目用 `actix_web::rt::time::sleep`；axum 项目用 `tokio::time::sleep`（Cargo.toml 已有 tokio 依赖） |
| 13 | 跨 compose 项目共享 external network 时，业务子系统 .env 的 `DATABASE_URL` 用 service name `postgres-data` 无法 DNS 解析 → `init_pool` 重试 60 次后 `panic!()` → 容器直接退出，compose 报 `dependency failed to start`（不是 `is unhealthy`） | 跨 compose 项目必须用 PG 容器的 `container_name` `ranxin-postgres-data` 作为 host；只有 ranxin-data 项目内部可用 service name `postgres-data` |
| 14 | `infra/ranxin-data/.env` 缺失 `DATABASE_URL` 变量，但 [config.rs](../../infra/ranxin-data/server/src/config.rs) `env::var("DATABASE_URL").expect()` 启动立即 panic，容器退出 → 同样报 `dependency failed to start` | 子系统 .env 必须显式列出 config.rs / from\_env() 引用的所有变量，禁止仅靠 docker-compose 注释承诺「由 .env 注入」 |
| 15 | `init-databases.sh` 是 PG 镜像 entrypoint 脚本（`/docker-entrypoint-initdb.d/`），**只在 pgdata-data 卷首次初始化时执行一次**。生产卷在 init 脚本新增 `db_ranxin_view` 库 / `view_app` / `control_app` 角色之前就已初始化，导致这些库和角色从未被创建。PG 对不存在的角色统一报 `password authentication failed`（防枚举），误导排查方向为密码问题 | DB-Admin Server 启动时必须用 superuser 幂等自愈检查（`ensure_business_databases_and_roles`），补齐缺失的业务库/角色/权限，不能依赖 init 脚本会在旧卷上重新执行 |
| 16 | `split_sql_statements` 按分号拆分 SQL，不处理 PostgreSQL dollar-quoted string（`$$ ... $$`），导致包含触发器函数（`CREATE FUNCTION ... AS $$ BEGIN ... END; $$`）的 migration 被错误截断，报 `unterminated dollar-quoted string` | SQL 拆分函数必须实现字符级状态机识别 `$tag$ ... $tag$` 区域，dollar-quoted 内的分号不作为语句分隔符；或直接用 `sqlx::raw_sql()` 执行完整脚本 |
| 17 | `infra/ranxin-data/.env` 缺失 `POSTGRES_PASSWORD` 时，PG 镜像 entrypoint 仍可启动（使用 trust auth），但 `init-databases.sh` 中的 `psql --username "$POSTGRES_USER"` 不会认证失败，导致业务库 migration **静默跳过**（无 panic、无 error，仅 WARN），最终库存在但无表 | `.env` 必须显式设置 `POSTGRES_PASSWORD`；DB-Admin Server 启动时的 `migrate_business_databases()` 会幂等补齐，但不能依赖它作为唯一保障——init 脚本失败时应 `set -e` 立即中止 |
| 18 | `DB_ADMIN_AES_KEY` 注释声称 `ranxin_aes_key_32bytes_padding!!!` 是 32 字节，但实际是 **33 字节**（三个 `!` 多一个），base64 解码后传给 `Aes256Gcm::new_from_slice` 报 `AES key must be 32 bytes, got 33`（CRYPTO\_ERROR 500），导致 `/api/assets/:id/tables` 解密 db\_password 时崩溃 | AES-256-GCM 密钥必须**严格 32 字节**，生成时用 `openssl rand -base64 32` 或显式校验字节长度，禁止靠"看起来像32字节"的变量名/注释自证；改 key 后需同步 `.env.enc` |
| 19 | 曾按旧规则「开源项目须提供 `.env.example`」创建了 `.env.example`，但本仓库约定只有 `.env.enc` 是唯一入库凭证；且 `env-vault.js lock`（`npm run env:lock`）会把 `.env.example` 一并误加密成 `.env.example.enc`（示例模板不应加密） | **禁止创建** **`.env.example`**；新增变量直接在 `.env` 维护，用 `npm run env:lock -- <密码>` 生成 `.env.enc` 入库，`npm run env:unlock -- <密码>` 解密即得最新模板（当前规定见凭证规范） |
| 20 | rmcp `StreamableHttpServerConfig::default()` 的 `allowed_hosts` 默认仅 `["localhost","127.0.0.1","::1"]`，公网经 Nginx `Host $host` 代理进来的 Host（如 `ranxin.cc`）不在白名单，Streamable HTTP tower 中间件直接返回 403 `Forbidden: Host header is not allowed`（防 DNS rebinding） | 接入 rmcp Streamable HTTP 的 MCP 服务必须用 `StreamableHttpServerConfig::default().with_allowed_hosts([...])` 显式放行公网域名（经 `MCP_ALLOWED_HOSTS` 注入），不能只配 `allowed_origins`（Origin 与 Host 是两层独立校验） |
| 21 | rmcp `#[tool]` 宏要求工具返回类型派生 `outputSchema` 根类型必须为 `object`；`Result<Json<String>, String>` 会生成 `{"type":"string"}` 非法 schema，rmcp 在 initialize/注册时直接 panic（日志 `Invalid output schema ... root type 'object', but found 'string'`），客户端收到 400 | 工具返回类型**禁止直接** **`Json<String>`**（根类型为 string → panic）。正确做法是返回**普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装）：此时 rmcp 不生成 outputSchema（无 panic），且走 `IntoContents` 生成 text `content`，客户端可正常渲染（详见 #22） |
| 22 | rmcp 工具返回 `Json<TextResult>`（object 根类型，outputSchema 合法）时，rmcp 会把结果放进 `structuredContent` 字段而 `content` 为空；部分客户端（如 Trae）只渲染 text `content`，导致工具调用成功但**所有结果显示为空** **`[]`**，功能看似不可用 | MCP 工具统一返回**普通** **`String`** **/** **`Result<String, String>`**（不带 `Json` 包装），走 `IntoContents` 生成 text `content`；不要用 `Json<T>` 包装文本。outputSchema 留空即可（MCP 规范不强制要求 outputSchema 存在） |
| 23 | 在 axum middleware 中用 `tokio::task_local!`（如 `API_KEY`）注入请求级上下文，依赖该上下文的**读操作**能正常工作，但**写操作**（POST/PUT/DELETE）间歇性返回 401。根因：rmcp `StreamableHttpService` 执行工具时会 `tokio::spawn` 新 task，task\_local 只在设置它的 task 及其子 task 中可见，rmcp 内部 spawn 的 task **不是** middleware task 的子 task，`try_with` 返回 `Err` → `unwrap_or_default()` 得到空串 → 请求未带 `X-API-Key` 头 → 后端 401。读操作偶发正常是因为 rmcp 某些路径在原 task 内同步执行 | MCP 服务**禁止用** **`task_local`** **传递请求级凭证**。需要全请求可用的字段（如 API Key、Client Name）应存入 `BackendClient` 字段，从环境变量（如 `MCP_API_KEY`）启动时一次性读取，让 rmcp spawn 的任意 task 都能通过 `self.client.api_key` 访问。axum middleware 只保留无状态校验（如 Origin 白名单） |
| 24 | 业务数据写入成功但接口返回 500：`doc_audit_logs.description` 列定义为 `TEXT NOT NULL DEFAULT ''`，SQL INSERT 中**显式绑定 NULL**（`Option<&str>` 为 `None`）时 DEFAULT 不生效，直接违反 NOT NULL 约束。规律极具迷惑性——传 `Some("描述")` 的 delete/rollback 正常，传 `None` 的 create/update/restore 全 500，且主数据已落库（审计 INSERT 在主写入之后）。排障还被 MCP 客户端掩盖：服务端错误体是 `{"error": ...}`（actix AppError），客户端只读 `json["detail"]`（FastAPI 风格）→ 错误信息为空，只见"服务端错误: 500" | 对 `NOT NULL DEFAULT` 列，Rust 侧 `Option` 参数绑定时一律 `unwrap_or(默认值)`，禁止把 SQL NULL 显式绑到 NOT NULL 列；跨服务错误体解析同时兼容 `detail`/`error` 字段。排障优先看服务端日志的 `DB error` 行，客户端报错可能被字段名不匹配吞掉 |
| 25 | MCP 客户端（TRAE 0.1.51）连接成功后过一段时间或服务端容器重建后，所有工具调用永久失败（日志 `POST /mcp/ 404 "Session not found"`），且 run\_mcp 包装层把成功响解析成空 `[]`。根因有二：① rmcp `LocalSessionManager` 默认 `keep_alive=300s` 空闲即销毁会话，容器重建也会清空全部内存会话；TRAE 收到 404 后**不按 MCP 规范重新 initialize**，一直复用缓存的旧 `Mcp-Session-Id` → 永久 404。② rmcp 有状态模式的 SSE 响应以 priming 空事件开头（`data:` + `id: 0/N` + `retry: 3000`），TRAE 解析器取首个事件为响应 → 空 `[]` | 面向 TRAE 等不规范客户端的 MCP 服务，一律用 `StreamableHttpServerConfig::default().with_stateful_mode(false).with_json_response(true)`：无状态模式**完全忽略** `Mcp-Session-Id` 头（旧 id 无害），POST 直接返回 `application/json`（无 SSE framing），两个问题同时根治；不需要 GET 推送流/断线续传的简单工具服务无副作用 |
| 26 | 共享 external network（`ranxin-network`）上，各子系统 compose 的**服务名别名会跨项目泄漏**：多个子系统都有名为 `server` 的服务，Docker DNS 对 `server` 返回 4 个 IP 轮询。ranxin-agent-memory 的 mcp-rust 用 `MCP_SERVER_URL=http://server:80` 调后端，约 75% 请求打到 ranxinview/tools/control 的 server 容器，Axum 默认 404 空 body → reqwest `.json()` 报 `error decoding response body`，MCP 所有工具统一返回「JSON 解析错误」（读 + 写全挂，与 #13 同根源但表现形式不同：#13 是解析失败，本条是解析到**错误的后端**） | 同一共享网桥上任何容器间互调（MCP → 后端、后端 → DB、nginx upstream 等）**一律用** **`container_name`**（如 `http://ranxin-agent-memory-server:80`），禁止用裸 compose 服务名；排障时用 `docker network inspect ranxin-network` + 容器内 `socket.gethostbyname_ex('server')` 验证别名是否被污染 |
| 27 | agent-memory 的 `db_upsert_project_memory` 函数签名带默认参数 `project_name="default"`，调用方 `upsert_project_document` 只传 `project_id` 未传名字 → **所有项目**的文档分块落库时 `project_name` 列全写成 `'default'`（schema 本身也是 `NOT NULL DEFAULT 'default'`，双重兜底掩盖了漏传）。症状：`GET /api/memories?project_name=default` 列出全部项目的分块（跨项目泄漏），但搜索功能正常（走 `project_id` 过滤优先级更高），极具迷惑性 | 关联对象（project\_id 等）与冗余名字字段（project\_name）成对出现时，**禁止依赖函数默认值填充名字字段**——调用方必须显式传真实值，或干脆不在冗余列存名字只存外键；新表设计优先「外键为主、名字列仅作展示冗余且由同一处代码填充」 |
| 28 | 自研 Gilbert 图片混淆采用「曲线序↔光栅序」置换（`out[i]=in[perm[i]]`），与通用在线工具（小番茄混淆 xiaofanqiehunxiao.com）的「沿曲线黄金比例循环移位」（`L=round((√5-1)/2·n)`，enc: `out[perm[(s+L)%n]]=in[perm[s]]`）语义不同——自混淆自解完全正常（自洽掩盖问题），但与通用格式互不解，用户拿通用混淆图实测才暴露 | 实现「业界惯例」类可逆算法（混淆/编码/序列化）前，必须先逆向主流实现的**精确语义**（置换方向、偏移量、起点、字节序），不能因为复用了同源曲线库就假定输出格式兼容；用对方源码提取的参考实现做逐像素/逐字节等价性离线验证后再落地 |
| 29 | 拖放上传区的 `dragover` 中加 `dataTransfer.types.includes('Files')` 过滤"仅响应文件拖入"，把 ranxin 工具坞的自定义 MIME 来源（剪切板暂存盘 `application/x-ranxin-clipboard-tray`、参考图库 `application/x-ranxin-reference-image`）全部拦截——这些来源的 types 不含 `Files`，dragover 不 `preventDefault` → `drop` 事件永不触发，剪贴板拖图上传静默失效 | drop 目标区的 `dragover` **必须无条件 `preventDefault`**（内部互斥用自有状态守卫，如 `draggingIdx !== null` 直接 return），**禁止按 `dataTransfer.types` 白名单过滤来源**；能否提取图片统一交给 `extractImagesFromDrop` 提取器判断（其内部按 MIME 优先级依次回退），dragover 层不做来源假设 |
| 30 | actix-web 在同一个 `web::scope("/api")` 下注册了 `web::scope("")`（file 模块：内部嵌套 /files、/upload、/export 子 scope），后续新增的 `scope("/photos")` 各端点全部 404（空 body，非 AppError JSON）——空前缀 scope 匹配 `/api` 下任意 tail，内部未命中即 404 终止且不回溯后续 service；`/api/health`、`/api/categories` 等注册在它之前的路由全部正常，极具迷惑性（`cargo check` 通过、二进制含新代码符号，唯独运行时路由表没有新 scope） | **禁止在业务路由聚合处使用空前缀 `web::scope("")`**（file 模块改为显式 `/files`、`/upload`、`/export` 前缀并列注册）；新增 scope 必须注册在一切通配/空前缀 scope **之前**；新模块路由必须配套 actix `test::init_service` 冒烟测试（如 `tests/route_smoke.rs`，断言非 404）进 CI，禁止只靠 `cargo check` 认为路由存在 |
| 31 | MCP 工具以 base64 参数传输大文件（照片 3.1MB → ~78 万字符 → 远超 AI 客户端单次读取 256KB 与参数 token 上限），AI 被迫多轮压缩图片降质（1200px→1000px→900px）+ 反复试错烧掉大量上下文。提供两步直传工具后在描述中标注 base64 工具为「【兜底】」试图引导——AI 仍无视标注直接选 base64（倾向「一次调用完成」，且不会意识到自己能用命令执行工具 curl 直传），问题依旧 | **大文件禁止经 LLM 上下文传输，且「描述引导」不可靠——必须直接把违规工具从 MCP 工具集中移除**（AI 只会使用列表里存在的工具，别无选择才会走正确路径）：MCP 上传类能力只暴露两步直传（①`create_*_upload` 颁发 COS 预签名 PUT URL + cos_key；②AI 用命令执行工具 `curl --data-binary @本地文件` 直传；③`register_*` 注册）；base64 上传保留为 HTTP 端点供管理端使用，但不注册为 MCP 工具。工具描述中的优先级标注仅是辅助，不能作为唯一防线 |
| 32 | `cos_url`（含域名的完整 URL）被当作业务数据写进多张图片表，域名切换后历史数据与新数据域名混用；同时 COS 自定义域名证书手动绑定、无自动续期（Let's Encrypt，2026-10-01 到期），过期后该 host 全部 TLS 失败（curl 报 `SEC_E_CERT_EXPIRED`，易被误判为"签名过期"），而对象本身 `curl -k` 仍 200 | 公网图片 URL 一律由 `cos_key` + 配置在读写层推导（`AppState::cos_object_url` / `apply_cos_url(s)`），禁止把域名写进数据库或信任客户端传入的 `cos_url`；域名/证书变更只改配置。COS 自定义域名应走 CDN 托管证书或纳入到期监控，不能依赖手动 90 天续期 |
| 33 | `ranxin-data` 的 `BUSINESS_MIGRATIONS` 没有版本表，DB-Admin 每次启动都会把列表内所有 migration 重放一遍；若在其中写带固定域名的 `UPDATE` 数据迁移，每次重启都会把数据"改回"旧域名 | 数据迁移（尤其包含环境相关常量）不要放进自动重放列表；派生数据交给代码在读写层从 SSOT 生成，DDL 迁移只做幂等结构变更 |

## 已复核的新记录

| # | 范围 / 版本 | 根因与证据 | 规避方式 |
| --- | --- | --- | --- |
| 34 | 本仓库 AI 规则；2026-10-26 核验 Codex 文档 | 原根文件为 54,828 字节；Codex 默认项目指令预算为 32 KiB，按字节截取会在原经验 #8 附近结束。参见 [官方加载说明](https://learn.chatgpt.com/docs/agent-configuration/agents-md)。 | 根规则预算 12 KiB、每个局部规则 8 KiB；按需读取 SOP 与历史记录，运行 `npm run rules:check` 检查文件和项目内指令链大小。 |
| 35 | 本地规则版本生成器；2026-10-26 | Git `core.autocrlf` 可在检出时转换换行；直接用当前文件字节判断正文修订，会把 CRLF/LF 转换误报为陈旧展示。`scripts/tests/rule-docs.test.js` 的换行等价用例复现并验证修复。 | 归档与生成物以 `.gitattributes -text` 保留字节，渲染模板固定 LF；只有与已校验历史正文逐字换行等价时沿用来源指纹，并单独保存快照字节哈希，不能忽略实际内容变化。 |
| 36 | memory；fastembed 7.7.0 / ort-sys 2.0.0-rc.15、原生分发 1.31.0；2026-11-15 | Linux 静态库引用 `__isoc23_*` 与 C++ `_M_replace_cold`，Debian Bookworm 链接失败；[memory Dockerfile](../../apps/ranxin-agent-memory/server/Dockerfile) 将 Rust 1.92 builder 与 runtime 成对改为 Trixie、使用 `libssl3t64` 后，镜像构建及动态库检查通过；[构建回归测试](../../scripts/tests/docker-build.test.js) 固定系统配对与缓存隔离。 | 按 [Docker §6.1](../standards/docker架构标准.md#61-国内源按下载渠道分别配置)匹配原生库 ABI，发行版变化同时隔离 apt/target 缓存，不复制单个新版 libc 修补；镜像成功不证明原模型、历史向量或数据库兼容。 |
| 37 | memory；Debian Trixie slim / apt OpenSSL HTTPS 引导；2026-11-15 | runtime 仅复制可读 CA bundle，仍缺 `/usr/lib/ssl` 默认信任路径别名，首次 HTTPS apt 证书校验失败；[memory Dockerfile](../../apps/ranxin-agent-memory/server/Dockerfile) 在首次 update/install 显式指定 `Acquire::https::CaInfo=/etc/ssl/certs/ca-certificates.crt` 后构建成功，[构建回归测试](../../scripts/tests/docker-build.test.js) 同时拦截关闭校验的写法。 | 按 [Docker §6.1](../standards/docker架构标准.md#61-国内源按下载渠道分别配置)为精简阶段明确 CA 路径；保留 TLS 和包签名校验，不导入未知证书，不把清空代理变量视为排除透明代理的证据。 |
