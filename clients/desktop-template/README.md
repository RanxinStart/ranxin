# 桌面客户端模板

沿用柚罐的 Tauri 2、Vue 3、TypeScript 分层方式。模板可独立启动，提供窗口、路由、主题偏好、浏览器预览和只读原生命令。游戏插件、外部进程、网络控制、文件系统读写及业务模型均留在柚罐。

## 新建项目

从仓库根目录执行以下示例。安装前需要 Bun 1.4.4、Rust、Windows C++ 构建工具、Windows SDK 及 WebView2。

```powershell
bun clients/desktop-template/create.mjs notes-desk "桌面笔记"
Set-Location clients/notes-desk
bun install --frozen-lockfile
bun run desktop:dev
```

第一个参数是小写短横线项目名，第二个参数是窗口显示名，可省略。第三个参数可以指定开发端口。默认从 1431 开始，跳过同级客户端已声明的端口，若端口被其他进程占用，Vite 会报错。调整 `src-tauri/tauri.conf.json` 中的 `build.devUrl` 即可，Vite 读取同一个值。

创建器只写入新的 `clients/<项目名>` 目录，更新包名、Cargo 和 Bun 锁文件、应用标识、窗口标题和端口，再调用工作区登记脚本。不会覆盖同名目录或创建 Git 仓库。若登记失败，生成结果仍会保留，按终端提示在仓库根目录执行 `bun run project:register clients/notes-desk "桌面笔记"` 即可。

## 开发与检查

| 命令 | 用途 |
| --- | --- |
| `bun run dev` | 浏览器预览，原生能力不可用 |
| `bun run desktop:dev` | 启动原生窗口与前端热更新 |
| `bun run check` | Biome 与 Vue 类型检查 |
| `bun run test` | 桥接测试及默认权限检查，模板自身还测试生成器 |
| `bun run native:check` | 按锁文件检查 Rust 代码 |
| `bun run build` | 仅生成前端资源 |
| `bun run desktop:build --debug` | 编译本地调试版可执行文件 |
| `bun run desktop:build` | 编译发布版可执行文件，不生成安装器或签名 |

## 扩展入口

在 `src/views` 新增业务页面，用 `src/router.ts` 和 `src/AppRoot.vue` 连接导航。主题令牌在 `src/style.css`，用户选择由 VueUse 持久化。

原生命令示例为 `src-tauri/src/runtime.rs` 中的 `runtime_info`。注册入口在 `src-tauri/src/main.rs`，前端统一通过 `src/api.ts` 调用，并检查返回值。新增命令时明确限定输入、调用窗口和可访问的资源。保留最小权限，按业务需要单独审查能力变化。

模板与已生成的项目互相独立。扩展模板时更新 `create.mjs` 中的文件清单，运行测试并用新目录试生成一次，确保不会复制缓存、凭证、构建产物或本地 Git 历史。
