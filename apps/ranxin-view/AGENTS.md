# ranxin-view 工作约定

继承仓库根 AGENTS.md；本文件适用于 `apps/ranxin-view/`。

## 实现与边界

- `server/` 是 Rust + Actix Web；`web/` 是 React + Vite；`mcp-doc/` 是 Rust + Axum 的 HTTP Agent 进程，保留旧 rmcp 代码。沿用现有栈，不把 Axum/Vue 专属写法套到业务后端和前端。
- 后端业务域在 `server/src/modules/`；遵循 [结构规范](../../docs/standards/backend-frontend-structure.md)的 handler/service/model 分层，Actix 路由使用其本身的注册接口。
- 新路由不使用会吞掉后续路由的空前缀 `web::scope("")`；覆盖实际路径和响应的路由测试，不能只编译。
- Agent 通过后端 API 操作数据，不直连数据库；新增能力先读 [HTTP Agent 规范](../../docs/standards/http-agent.md)。仅明确维护旧 MCP 时读 [MCP 维护规范](../../docs/standards/mcp-service.md)，不擅自新增或恢复远程 MCP。
- 上传大文件走预签名直传与注册，禁止经过 LLM 参数传 base64；媒体公网 URL 从对象 key 和配置推导，不把固定域名写进数据。
- Schema 在共享迁移目录维护，不将历史计划中的 SQLite 描述当作当前实现依据。

## 验证命令

以下均在对应工作目录执行，先确认依赖已安装；不因局部修改升级锁定依赖。

| 工作目录 | 命令 | 用途 |
| --- | --- | --- |
| `web/` | `bun run build` | TypeScript + Vite 构建 |
| `web/` | `bun run lint` | 相关前端修改的 ESLint 检查 |
| `server/` | `cargo check`；`cargo test` | 编译与相关 Rust 测试 |
| `mcp-doc/` | `cargo check`；`cargo test` | Agent 编译与相关测试；旧 MCP 测试仅在涉及其维护时适用 |

当前前端未声明 `test` 脚本。API/鉴权/Agent 行为变更需运行或补充相应测试；依赖外部服务的检查使用隔离环境。文档变更按根规则检查即可。
