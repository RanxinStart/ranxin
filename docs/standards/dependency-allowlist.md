# 直接依赖白名单

本表是 Ranxin 仓库新增第三方直接依赖的可选清单，适用于运行时、开发、构建和测试依赖。按包名精确匹配。必装项由领域规范确定，其他条目按实际需求选用。已在清单与 lockfile 中存在的依赖按原项目范围维护，其历史存在不构成其他项目新增的依据。

## 新增依赖流程

1. 先核对当前项目、标准库与已引入依赖是否已提供所需能力。
2. 新增前比对准确包名和用途。命中白名单后仍需核对版本、来源、许可证、维护状态、框架兼容性及 lockfile 变化。相同包名在不同包管理生态中分别核对。
3. 白名单缺项时，先向用户报告包名、功能、采用理由、目标项目、拟用版本和替代方案，等用户明确同意后更新本表再引入。禁止通过脚手架、别名或先装后报绕过。脚手架产出的所有直接依赖同样检查。
4. 传递依赖由锁文件审阅，留意来源和重大变化。已登记为传递依赖的包在改为直接依赖时重新按本流程核对。

## npm 前端条目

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
| `@types/node` | Vite 等 Node.js 工具配置使用的类型声明，按运行环境选版本。 |
| `codemirror` | CodeMirror 6 编辑器基础包，提供 `basicSetup` 与编辑器视图，用于源码/配置编辑。 |
| `@codemirror/lang-yaml` | CodeMirror 6 的 YAML 语言支持，用于配置文本高亮与编辑。 |
| `@codemirror/lang-json` | CodeMirror 6 的 JSON 语言支持，用于配置文本高亮与编辑。 |

## Rust（Cargo）条目

| 包名 | 功能和适用场景 |
|---|---|
| `serde_yaml` | YAML 解析与结构校验，用于配置格式的校验、导入和渲染检查。 |
| `sha2` | SHA-256 摘要，用于 token 哈希与确定性派生，须配合恒定时间或哈希查表使用。 |
| `aes-gcm` | AES-256-GCM 认证加密，用于需要可还原且防篡改的短期凭证密文。 |
| `base64` | base64/base64url 编解码，用于 URL 安全 token 与密文传输格式。 |

`create-vite` 可作为一次性初始化工具运行。生成的 `package.json` 经审阅后再安装。其他生态或用途尚无批准条目时按缺项流程处理。
