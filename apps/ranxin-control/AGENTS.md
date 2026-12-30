# ranxin-control 工作约定

继承仓库根 AGENTS.md；本文件适用于 `apps/ranxin-control/`。

## 控制面边界

- `server/` 使用 Rust + Axum，`web/` 使用 Vue 3 + TypeScript + Vite；按 [结构规范](../../docs/standards/backend-frontend-structure.md)组织业务域。
- `web/` 遵循 [前端配置基线](../../docs/standards/frontend-config.md)。业务弹窗在 `popup/` 按域组织，通过根组件的 `FunctionGenView` 和 Reka UI 渲染。前端 API 请求统一经过 `web/src/api.ts`。
- control 是唯一认证中心。密码验证沿用 `bcrypt::verify`，API Key/JWT 与用户权限遵循 [统一鉴权](../../docs/standards/unified-auth.md)，不得改成明文密码比较。
- Gateway 配置由 control 生成；修改生成、apply/rollback 或生命周期必须先读 [架构规范](../../docs/standards/architecture.md)，不能将业务路径路由上移到 Gateway。
- 验证 DB 状态、候选配置检查、文件替换和失败补偿；上线只在 apply 成功后落状态，失败按现有契约回退 offline。
- 保留启动后延迟协调 `reconcile_pending_events` 的恢复机制；测试 apply 失败和中断恢复，不能靠真实生产重启做验证。
- 新增 Agent 能力和签名认领按 [HTTP Agent 规范](../../docs/standards/http-agent.md)。只有明确维护既有 MCP 或用户授权恢复旧远程链路才按 [MCP 维护规范](../../docs/standards/mcp-service.md)核对 MCP 中心的登记项目归属与入口；接入候选由 `/api/mcp/connection-targets` 返回，不再向前端复制 URL 常量。已有 OAuth 资源与明确的工具 scope 映射形成资源目录，工具组只取当前权限交集；登记不自动扩权，Schema 仍由 ranxin-data 集中迁移。
- 文件中心的对象卷只挂载 Control server；内部文件路由在 Entry 屏蔽并按项目凭证校验。管理页面只读，要求超级管理员。上传与下载写入审计，Control 接口只处理文件对象元数据与内容。
- `mcp-runtime/` 是可独立构建的低权限执行组件，不在当前 control Compose 服务中。仅在用户明确授权恢复旧远程链路且要求另行部署时只挂载临时 capability 文件，禁止注入 control `.env`、数据库、JWT 签名密钥、Docker socket 或项目写目录。后端委托保留原调用者，每次使用复核来源撤销、到期、版本和当前工具策略。
- control server 的 Docker 构建上下文为本目录，使用 `server/Dockerfile`；`.dockerignore` 只纳入 server 与 Runtime 源码。开发依赖中的 Runtime 用于隔离集成测试，不从并发服务镜像复制产物。

## 验证命令

| 工作目录 | 命令 | 用途 |
| --- | --- | --- |
| `web/` | `bun run lint`、`bun run check`、`bun run build` | Biome 快检、增量类型检查和 Vite 生产构建 |
| `web/` | `bun scripts/preview-fixtures.mjs` | 在本机用构建产物和示例接口核对界面 |
| `server/` | `cargo check`；`cargo test` | 编译与相关 Rust 测试 |
| `mcp-runtime/` | `cargo check --locked`；`cargo test --locked` | 协议执行容器检查；完整 PG/HTTP 集成测试位于 server MCP tests |

前端界面复核使用本地 fixture。鉴权和配置应用的行为测试应隔离 DB、Docker 和 Nginx。发布、reload 及容器重启按当前任务已有授权执行。

MCP 集成测试仅接受显式的本地可丢弃测试库；常规测试默认忽略需要 PG 的用例，交付时不能把忽略项当作通过。`MCP_UI_REVIEW=1` 只在对应隔离测试下临时开放本地验收 API，使用测试身份，不能用于部署或生产登录。
