# ranxin-agent-memory 工作约定

先遵循 [根规则](../AGENTS.md)，本文件适用于 `ranxin-agent-memory/`。

## 实现与边界

- `server/` 是 Python + FastAPI；`web/` 是 Vue + Vite；`mcp-rust/` 是 Rust rmcp + Axum。沿用现有技术栈和路由层级。
- Python 请求处理在 `server/src/api/`，业务逻辑在 `server/src/services/`；按 [结构规范](../docs/standards/backend-frontend-structure.md)逐步分层，不在局部修复时整仓重构。
- `server/src/api/auth.py` 的本地登录降级是待迁移的历史例外，范围和条件见 [统一鉴权](../docs/standards/unified-auth.md)。禁止复制为新服务方案；普通登录拒绝不能触发本地回退。
- 数据库由 ranxin-data 托管，跨 Compose 依赖通过重试及就绪检查处理；业务服务不创建 Schema。
- 项目隔离以实际项目 ID 为准；同时写冗余名称时显式传入真实名称，不能让默认 `default` 掩盖漏传。
- MCP 身份、客户端兼容及 Host 校验见 [MCP 规范](../docs/standards/mcp-service.md)，历史记录按版本复核。

## 验证命令与限制

| 工作目录 | 命令 | 用途 / 前提 |
| --- | --- | --- |
| `web/` | `npm run build` | 安装已有依赖后运行 Vite 构建 |
| `server/` | `python -m pytest tests/` | Python 测试；需要 requirements 和开发依赖，先隔离外部依赖 |
| `mcp-rust/` | `cargo check`；`cargo test` | Rust MCP 编译与相关测试 |

现有 Python 测试导入应用，并包含历史默认账号及运行环境假设；执行前使用独立测试配置、数据库和模拟的 control/模型服务，不得连接生产。发现过时断言时报告或在相应任务中修正，不能把它当作当前登录契约。
前端存在引用 Vitest 的测试文件，但清单未安装该运行器也未声明 `test` 脚本；不能声称已执行前端测试。文档变更按根规则检查即可。
