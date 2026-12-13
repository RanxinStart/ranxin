# ranxin-skill 工作约定

先遵循 [根规则](../../AGENTS.md)。`server/` 使用 Rust 1.92、Axum 与 SQLx，`web/` 使用 Vue 3、TypeScript 和 Bun。skill.ranxin.cc 的 Project Entry 分发前端、`/api/` 和 `/mcp`。登录由 Control 统一认证，技能元数据和审计通过 [集中迁移](../../docs/standards/database-migrations.md)维护。

- 技能包经校验、规范化 ZIP 打包后放入 Control 文件中心。草稿和发布记录通过不可变包 SHA-256 关联。MCP 上传说明要求调用方在打包前自行检查技能及配套资源。上传成功后生成草稿，发布和回滚由超级管理员确认，版本默认指针通过事务更新。
- 远程 `/mcp` 使用 Streamable HTTP。Control 校验 `skill:read` 查询及导出已发布版本，校验绑定管理员的 `skill:write` 上传预先打好的 `.skill` 草稿。MCP 只交换路径、元数据或短期传输凭证；文件字节由本机 HTTP 客户端直接传输。
- 本机 MCP 使用 stdio，经技能 API 访问已发布目录。使用前显式登录，每次加载先确认版本和访问权限。按来源、技能、版本和摘要隔离缓存。下载包和已解压内容需要校验，先写临时目录再原子安装。缓存处理只读写技能文件。
- 在 `server/` 运行 `cargo +1.92.0 test --locked`，在 `web/` 运行 `bun run check` 和 `bun run build`。API 行为与迁移复核使用隔离 PG 和临时文件卷。真实发布、部署和凭证维护按当前授权执行。
