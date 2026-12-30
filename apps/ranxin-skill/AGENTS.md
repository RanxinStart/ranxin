# ranxin-skill 工作约定

继承仓库根 AGENTS.md。`server/` 使用 Rust 1.92、Axum 与 SQLx，`web/` 使用 Vue 3、TypeScript 和 Bun。Entry 当前提供前端和 `/api/`，明确不转发远程 `/mcp`、OAuth 元数据与 `/api/skill-transfers/`。登录由 Control 统一认证；技能元数据和审计由 [集中迁移](../../docs/standards/database-migrations.md)维护。

- 技能包经校验、规范化 ZIP 打包后放入 Control 文件中心。草稿和发布记录通过不可变包 SHA-256 关联。MCP 上传说明要求调用方在打包前自行检查技能及配套资源。上传成功后生成草稿，发布和回滚由超级管理员确认，版本默认指针通过事务更新。
- 新增 Agent 能力按 [HTTP Agent 规范](../../docs/standards/http-agent.md)；既有本机 stdio 维护按 [MCP 维护规范](../../docs/standards/mcp-service.md)，各自核对调用者身份与权限；不把历史 Streamable HTTP 说明视作远程入口现状，不擅自新增或恢复已拒绝的路径。仅在用户明确授权变更入口时验证鉴权、传输与 Entry 路由。
- 本机 MCP 使用 stdio，经技能 API 访问已发布目录。使用前显式登录，每次加载先确认版本和访问权限。按来源、技能、版本和摘要隔离缓存。下载包和已解压内容需要校验，先写临时目录再原子安装。缓存处理只读写技能文件。
- 在 `server/` 运行 `cargo +1.92.0 test --locked`，在 `web/` 运行 `bun run check` 和 `bun run build`。API 行为与迁移复核使用隔离 PG 和临时文件卷。真实发布、部署和凭证维护按当前授权执行。
