# ranxin-control 工作约定

先遵循 [根规则](../AGENTS.md)，本文件适用于 `ranxin-control/`。

## 控制面边界

- `server/` 使用 Rust + Axum，`web/` 使用 Vue 3 + TypeScript + Vite；按 [结构规范](../docs/standards/backend-frontend-structure.md)组织业务域。
- control 是唯一认证中心。密码验证沿用 `bcrypt::verify`，API Key/JWT 与用户权限遵循 [统一鉴权](../docs/standards/unified-auth.md)，不得改成明文密码比较。
- Gateway 配置由 control 生成；修改生成、apply/rollback 或生命周期必须先读 [架构规范](../docs/standards/architecture.md)，不能将业务路径路由上移到 Gateway。
- 验证 DB 状态、候选配置检查、文件替换和失败补偿；上线只在 apply 成功后落状态，失败按现有契约回退 offline。
- 保留启动后延迟协调 `reconcile_pending_events` 的恢复机制；测试 apply 失败和中断恢复，不能靠真实生产重启做验证。
- 新 MCP 服务同时维护 `web/src/views/ApiKeys.vue` 的 `MCP_TARGETS` 接入示例；Schema 仍由 ranxin-data 集中迁移。

## 验证命令

| 工作目录 | 命令 | 用途 |
| --- | --- | --- |
| `web/` | `npm run build` | vue-tsc 类型检查 + Vite 构建 |
| `server/` | `cargo check`；`cargo test` | 编译与相关 Rust 测试 |

当前前端未声明独立 `test` 或 `lint` 脚本。鉴权和配置应用的行为测试应隔离 DB、Docker 和 Nginx；发布、reload 及容器重启按当前任务已有授权执行。
