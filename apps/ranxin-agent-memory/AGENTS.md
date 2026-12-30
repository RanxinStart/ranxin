# ranxin-agent-memory 工作约定

继承仓库根 AGENTS.md；本文件适用于 `apps/ranxin-agent-memory/`。

## 实现与边界

- `server/` 使用 Rust 1.92 + Axum + SQLx，按 `modules/{auth,memory,project,policy}/` 四件套分层；`web/` 是 Bun + Vue + Vite；`mcp-rust/` 是独立 Rust + Axum 的 HTTP Agent 进程，保留旧 rmcp 源码。目录职责见 [结构规范](../../docs/standards/backend-frontend-structure.md)。
- 保持已发布 HTTP 方法、路径、分页和 `detail` 错误格式的兼容；24 条是既有盘点，不是接口数量上限。Agent 通过后端 API 访问，不合并容器或直连数据库。
- 登录仅代理 control，验证共享 HS256 JWT；control 不可达返回 503，拒绝或限流不能回退本地账号。旧 `ADMIN_USER` / `ADMIN_PASS` 不再消费，配置维护按 [统一鉴权](../../docs/standards/unified-auth.md)与 [凭证规范](../../docs/standards/secrets-management.md)执行，不为清理旧变量自动读取或重加密凭证。
- 客户端 IP 仅信任 `MEMORY_TRUSTED_PROXY_IPS` 中逗号分隔的精确 IP，默认列表为空。只有 socket 对端在信任列表中才解析 `X-Forwarded-For`，从右向左剥离明确登记的 Entry / Gateway / Host 代理 IP；否则使用 socket 对端，保持安全但多个客户端可能共享限流桶。部署前核对实际代理地址并在授权配置维护中登记，不自动修改 `.env`。
- 委托头 `X-MCP-Delegation` 优先于 API Key 和 Bearer；委托校验失败必须拒绝，不降级为服务身份。请求身份保持隔离，API Key 正向缓存最长 60 秒。
- 数据库由 ranxin-data 托管，跨 Compose 依赖通过有界重试及就绪检查处理；业务服务不创建 Schema。项目隔离以实际项目 ID 为准，冗余名字显式传真实值。
- 本地向量使用 Rust `fastembed 7.7.0` CPU ONNX，保持 BGE-small-zh-v1.5 的 512 维接口。加载原 `/models` 缓存中的 `model_optimized.onnx` 及 tokenizer 配套文件；缺少原产物时拒绝就绪，不静默替换 Rust 默认模型或重算历史向量。模型名称和维数一致不等于数值兼容已验证。
- 新增 Agent 能力、签名和权限按 [HTTP Agent 规范](../../docs/standards/http-agent.md)。仅明确维护旧 MCP 时读 [MCP 维护规范](../../docs/standards/mcp-service.md) 并按版本核验历史身份、Host 与兼容边界；不擅自新增或恢复远程 MCP。清理源码不删除数据库、模型卷、加密配置或历史快照。

## 验证命令与限制

| 工作目录 | 命令 | 用途 / 前提 |
| --- | --- | --- |
| `web/` | `bun run build` | 按已有锁文件安装后执行 Vite 构建 |
| `server/` | `cargo fmt --check`；`cargo check --locked`；`cargo test --locked` | Rust 1.92；普通测试隔离 control、LLM 与模型，不连接生产 |
| `server/` | `cargo test --locked --test business -- --ignored` | 仅显式配置 `MEMORY_TEST_DATABASE_URL`，且目标为本机可丢弃的 `db_ranxin_memory_test`；已有 Schema 与 pgvector 由测试环境预先提供 |
| `mcp-rust/` | `cargo check --locked`；`cargo test --locked` | Agent 协议、签名与权限测试；旧 MCP 测试仅在涉及其维护时适用 |

真实模型、原向量兼容、PostgreSQL 和 Docker 验证分别记录；未执行或忽略的测试不能算通过。模型测试需显式准备原产物与基准，不能用 mock 输出证明检索等价。前端旧测试引用 Vitest，但清单未安装运行器也未声明 `test` 脚本，不能声称已执行。文档变更按根规则维护语义展示、关联与版本。
