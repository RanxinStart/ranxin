# ranxin-agent-memory

个人 AI 记忆服务：Rust/Axum 后端、本地 ONNX 嵌入、pgvector 检索、MiniMax 事实提取，以及 Vue 管理界面和独立 HTTP Agent API。

## 技术与职责

| 运行单元 | 技术 / 职责 |
| --- | --- |
| `server/` | Rust 1.92、Axum、SQLx；24 个 HTTP 方法/路径契约、记忆与项目文档、策略与鉴权 |
| `mcp-rust/` | rmcp + Axum，Streamable HTTP；通过后端 API 操作记忆，保持独立容器 |
| `web/` | Bun、Vue、Vite；记忆与项目知识库管理 |
| 共享数据库 | ranxin-data 的 PostgreSQL + pgvector，业务 Schema 集中迁移 |

流量遵循 Host Nginx → Gateway → memory-entry → web / server / mcp。HTTP 内部端口为 80，不直接发布公网业务端口；公网入口使用 `memory.ranxin.cc`。服务间通过 `ranxin-network` 的唯一容器名寻址。

## 模型与数据兼容

向量接口继续使用 `BAAI/bge-small-zh-v1.5` 的 512 维结果，Rust 推理采用 `fastembed 7.7.0` CPU ONNX。旧 Python fastembed 0.3.6 使用 Qdrant 的 `model_optimized.onnx`，与 Rust 模型注册表默认下载的 Xenova ONNX 产物不是同一文件；不能仅凭模型名称与维数相同宣称兼容。

后端加载原 `models` 卷中的 `model_optimized.onnx` 和配套 `tokenizer.json`、`config.json`、`special_tokens_map.json`、`tokenizer_config.json`。`EMBEDDER_MODEL_DIR` 默认 `/models`；缓存缺失时拒绝就绪，不静默下载替代模型或改写历史向量。保留模型卷和数据库；原向量数值及检索排序需以独立基准验证。

Linux Docker 的 builder/runtime 成对使用 Debian Trixie，以满足 `ort-sys 2.0.0-rc.15` 原生分发的 glibc/C++ ABI 要求；Bookworm 构建已确认缺少 `__isoc23_*` 等链接符号。该系统调整不改变模型产物、Schema 或数据卷，实际镜像验证仍需分别记录。

## 配置

配置放在本子系统根 `.env`，通过 Compose `env_file` 注入；明文不入库，维护方式见 [凭证规范](../docs/standards/secrets-management.md)。

- `POSTGRES_HOST` / `POSTGRES_PORT` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB`：所属记忆库连接；业务账号仅有必要 DML 权限。
- `JWT_SECRET` / `JWT_ISSUER` / `CONTROL_URL`：共享令牌验证与 control 登录代理。control 不可达时返回 503，不再读取 `ADMIN_USER` / `ADMIN_PASS` 或执行本地账号回退。
- `MEMORY_TRUSTED_PROXY_IPS`：逗号分隔的精确代理 IP，默认空列表。只有 socket 对端明确受信任才解析 `X-Forwarded-For`，从右向左剥离已登记的 Entry / Gateway / Host 地址，以首个不受信任地址识别客户端；否则忽略转发头、使用 socket 对端。默认行为安全，但经同一未登记代理的客户端会共享 IP 限流桶；发布前须核对并登记实际代理链，不能用整个内网网段或客户端自报首跳代替。此项属于部署配置前提，本次源码迁移不修改 `.env`。
- `ANTHROPIC_API_KEY` / `ANTHROPIC_BASE_URL`：MiniMax M2.7 的 Messages 兼容 HTTP 接口；无需 Python SDK。
- `EMBEDDER_MODEL_DIR`：原 ONNX 模型缓存根目录。
- `BUILD_TIME`：版本接口的构建时间；`PORT` 默认 80，使用默认值时删除变量行，不写空值。
- Agent 能力使用 Control 的 SSH 签名授权，委托保留请求发起人身份。

## 本地验证与部署边界

在 `server/` 使用固定 Rust 工具链执行 `cargo fmt --check`、`cargo check --locked`、`cargo test --locked`；在 `web/` 执行 `bun install --frozen-lockfile` 与 `bun run build`。HTTP Agent 运行在 `mcp-rust/` crate。

普通测试使用隔离的 control、LLM 与模型替身。后端 JSON 请求体上限为 16 MiB，超限返回 `413` 与 `detail` 错误体；公网入口仍受既有 Entry 的独立限制，本次不扩大代理上传上限。真实 PostgreSQL 测试仅接受显式的本机可丢弃库 `db_ranxin_memory_test`，通过 `MEMORY_TEST_DATABASE_URL` 配置，不能继承生产连接。真实模型测试、历史向量兼容及 Docker 检查分别报告，未执行项不视为通过。

实际构建、发布、凭证同步与回退遵循 [构建发布规则](../docs/guides/build-release.md) 和 [局部工作约定](AGENTS.md)。代码迁移或测试通过不等于已部署，不自动重启生产容器、删除模型卷或重置数据库。


## Agent HTTP 接入

Ranxin 技能库的 `agent-call.sh --service memory --list` 可读取记忆服务的 OpenAPI。
`agent-call.sh --service memory list_memories '{}'` 使用同一把已在 Control 认领的
SSH 密钥调用能力。记忆服务 namespace 为 `ranxin-agent-memory`。

OpenAPI 位于 `GET /api/agent/openapi.json`，各项能力通过 `POST /api/agent/<能力名>` 调用。
Project Entry 将该前缀转发给记忆工具容器。原始请求在 Control 验签，后端每次使用短期委托
均重新检查签名者和账号状态。读权限需要有效的签名者，写权限还需要管理员角色。
同一签名的 nonce 在 Control 进程内登记，多实例需要共享重放状态。
