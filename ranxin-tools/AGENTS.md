# ranxin-tools 工作约定

先遵循 [根规则](../AGENTS.md)，本文件适用于 `ranxin-tools/`。

## 实现与边界

- `server/` 使用 Rust + Axum，`web/` 使用 Vue 3 + TypeScript + Vite；业务域按 [结构规范](../docs/standards/backend-frontend-structure.md)组织。
- 公开应用策略以根目录 `auth-policy.toml` 为准；公开白名单不覆盖 `secured_paths` 的 JWT 要求，处理器仍须实施资源权限校验。
- 共用 ranxin-data PostgreSQL，使用唯一内部地址及有界启动重试，不增加私有数据库或业务初始化 DDL。
- 工具坞、剪贴板和参考图库通过自定义 MIME 拖图；调整上传拖放时复用 `extractImagesFromDrop`，不能仅接受 `Files` 而屏蔽内部来源。
- 处理兼容性算法前确认格式语义，使用独立参考样例验证；只做自编码再自解码无法证明兼容。

## 验证命令

| 工作目录 | 命令 | 用途 |
| --- | --- | --- |
| `web/` | `bun run check`；`bun run build` | Biome 格式/lint 与 vue-tsc 类型检查；构建仅证明可打包 |
| `server/` | `cargo check`；`cargo test` | 编译与相关 Rust 测试 |

前端未声明 `test` 脚本；`bun run check` 覆盖 Biome 与类型检查，Vite 构建通过不代表这些检查已执行。涉及拖放、交互或算法时补充针对实际来源/参考格式的验证；API/鉴权变更按根规则验证行为。
