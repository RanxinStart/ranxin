# 直接依赖白名单

本表是 Ranxin 仓库新增第三方直接依赖的可选清单，适用于运行时、开发、构建和测试依赖。按包名精确匹配。必装项由领域规范确定，其他条目按实际需求选用。已在清单与 lockfile 中存在的依赖按原项目范围维护，其历史存在不构成其他项目新增的依据。

## 新增依赖流程

1. 先核对当前项目、标准库与已引入依赖是否已提供所需能力。
2. 新增前比对准确包名和用途。命中白名单后仍需核对版本、来源、许可证、维护状态、框架兼容性及 lockfile 变化。相同包名在不同包管理生态中分别核对。
3. 白名单缺项时，先向用户报告包名、功能、采用理由、目标项目、拟用版本和替代方案，等用户明确同意后更新本表再引入。禁止通过脚手架、别名或先装后报绕过。脚手架产出的所有直接依赖同样检查。
4. 传递依赖由锁文件审阅，留意来源和重大变化。已登记为传递依赖的包在改为直接依赖时重新按本流程核对。

## Bun 前端包条目

| 包名 | 功能和适用场景 |
|---|---|
| `vue` | Vue 3 运行时与 Composition API，前端框架。 |
| `typescript` | TypeScript 类型系统与配置。 |
| `vue-tsc` | Vue SFC 与 TypeScript 项目引用的类型检查。 |
| `@vueuse/core` | 通用组合式函数，如浏览器状态、事件、观察器和计时器。 |
| `vite` | 前端开发服务器和生产构建，采用原生 Rolldown 的稳定版本。 |
| `@vitejs/plugin-vue` | 让 Vite 编译 Vue 单文件组件。 |
| `@biomejs/biome` | 格式、lint 和 assist 自检。 |
| `tailwindcss` | v4 CSS 工具类与主题令牌。 |
| `@tailwindcss/vite` | Tailwind v4 的 Vite 构建集成。 |
| `reka-ui` | 无样式的 Vue UI 原语，提供弹窗、键盘和焦点行为。 |
| `@stardev/fn-component-gen` | Vue 函数式弹窗入口、挂载和结果回传。采用前先读 [使用及审查记录](fn-component-gen.md)。 |
| `@lucide/vue` | Lucide 图标集在 Vue 3 中的官方组件包，用于界面图标。 |
| `vue-router` | Vue 3 应用路由、导航守卫和路由参数，按项目需要使用 v4。 |
| `axios` | 统一 HTTP API 客户端，承载项目约定的拦截器与错误处理。 |
| `pinia` | 需要跨页面全局业务状态时采用的 Vue 状态库。 |
| `@vue/tsconfig` | Vue 官方 TypeScript 基础配置，可由项目 tsconfig 按需继承。 |
| `@types/node` | Bun 的 `node:*` 兼容 API 与 Vite 工具链所需类型声明；保留类型依赖，不要求安装或运行 Node。 |
| `codemirror` | CodeMirror 6 编辑器基础包，提供 `basicSetup` 与编辑器视图，用于源码/配置编辑。 |
| `@codemirror/lang-yaml` | CodeMirror 6 的 YAML 语言支持，用于配置文本高亮与编辑。 |
| `@codemirror/lang-json` | CodeMirror 6 的 JSON 语言支持，用于配置文本高亮与编辑。 |

## Bun 本地推理依赖

| 包名 | 功能和适用场景 |
| --- | --- |
| `node-llama-cpp` | 工作台本地模型服务在 Bun 进程内加载 GGUF，使用 CPU 或 CUDA 翻译。 |
| `stable-diffusion.cpp` | 工作台本地模型用 Bun FFI 调用 Windows x64 CUDA 12 发行版 `master-1352-400a530` 的 DLL 执行 MOSS-Image 文生图，加载前核验固定发行包与库文件。 |
| `onnxruntime-node` | 工作台「本地模型」独立进程加载已登记的 ONNX 模型。 |
| `sharp` | 工作台「本地模型」独立进程解码图片、处理尺寸与颜色、将生成的像素编码为 PNG。 |

## Rust（Cargo）条目

| 包名 | 功能和适用场景 |
|---|---|
| `axum` / `tokio` | memory 后端 HTTP 与异步执行，分别使用 0.8 / 1 系列。 |
| `sqlx` | memory 后端 PostgreSQL 连接池与参数化查询，0.8 系列。 |
| `tower-http` | memory 后端 HTTP CORS 等中间件，0.6 系列。 |
| `serde` / `serde_json` | memory 请求响应及 JSON 数据，1 系列。 |
| `uuid` / `chrono` | memory UUID 与时间类型，1 / 0.4 系列。 |
| `dotenvy` | memory 子系统本地配置加载，0.15 系列。 |
| `reqwest` | memory 调用 control 和 MiniMax，0.12 系列。 |
| `jsonwebtoken` | memory 共享 HS256 JWT 验证，9 系列；不独立签发登录令牌。 |
| `thiserror` | memory 统一错误类型，2 系列。 |
| `tracing` / `tracing-subscriber` | memory 脱敏日志及关键写操作审计，0.1 / 0.3 系列。 |
| `fastembed` | memory CPU ONNX 本地向量推理，精确锁定 7.7.0（memory crate 固定 Rust 1.92.0）；保持 BGE-small-zh-v1.5 512 维，数值兼容需另行验证。 |
| `tower` / `http-body-util` | memory 隔离 HTTP 测试，0.5 / 0.1 系列。 |
| `serde_yaml` | YAML 解析与结构校验，用于配置格式的校验、导入和渲染检查。 |
| `sha2` | SHA-256 摘要，用于 token 哈希与确定性派生，须配合恒定时间或哈希查表使用。 |
| `aes-gcm` | AES-256-GCM 认证加密，用于需要可还原且防篡改的短期凭证密文。 |
| `base64` | base64/base64url 编解码，用于 URL 安全 token 与密文传输格式。 |

| `zip` | ranxin-skill 2.x，仅启用 deflate，用于技能包打包和有界校验解压。 |
| `rmcp` | ranxin-skill 1.7.x，用于本机 stdio 服务，复用 SDK 的 schema 派生。 |
| `toml` | ranxin-skill 0.8.x，用于读取明文统一鉴权策略。 |
| `webview2-com` | 工作台 Windows 原生宿主专用，精确锁定 0.38.0（沿用 Tauri 已锁定版本）；用于 HTML 预览子视图加载前的请求隔离，以及仅已核验工作台主视图的主动剪贴板读取权限，不向第三方视图、frame 或 HTTP 开放。 |
| `windows-core` | 工作台 Windows 原生宿主专用，精确锁定 0.61.2（沿用 webview2-com 的已锁定传递依赖）；用标准 COM Interface 转换操作版本化权限接口，确保剪贴板读授权每次生效而不写入 profile。 |
| `utoipa` / `utoipa-axum` | Agent 能力的 OpenAPI 3.1 描述，6 / 0.3 系列。只做描述与路由收集，不参与鉴权；参数 schema 由 serde 类型派生。 |

`create-vite` 可作为一次性初始化工具运行。生成的 `package.json` 经审阅后再安装。其他生态或用途尚无批准条目时按缺项流程处理。

## V4 客户端与开发包

| 包名 | 适用范围 |
|---|---|
| `@tauri-apps/api` 2.11.1、`@tauri-apps/cli` 2.8.4 | 桌面模板及其派生客户端的 IPC 与构建工具，按能力最小授权。 |
| `tauri` 2.11.5、`tauri-build` 2.6.3 | 上述客户端的 Rust 运行和构建。 |
| `jsdom` 31.0.1 | fn-component-gen 的 DOM 测试，替代外部绝对路径。 |
| `rollup` 4、`rollup-plugin-dts` 6、`rollup-plugin-esbuild` 6、`esbuild` 0.28 | stardev 开发包的库构建和类型声明打包。 |

导入快照保留上游清单与锁文件，后续新增直接依赖仍逐项核对。
