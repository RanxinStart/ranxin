# 前端技术规范

新建业务前端和明确纳入技术栈迁移的项目必须遵守本规范。修改前端前按任务读取对应正文。

| 工作 | 必须先读 |
|---|---|
| 新建、迁移或核对 npm、Biome、TypeScript、Vite 与 Git 配置 | [前端配置基线与核对](../standards/frontend-config.md) |
| Vue 单文件组件、TypeScript、类型检查配置、路径别名 | [Vue 与 TypeScript 编码](../standards/vue-typescript.md) |
| 组件及弹窗目录、接口类型与业务 API 边界 | [前后端结构标准](../standards/backend-frontend-structure.md) |
| 通用组合式逻辑 | [VueUse 使用规范](../standards/vueuse.md) |
| 样式、主题、第三方 UI 组件 | [Tailwind v4 与 Reka UI](../standards/frontend-styles.md) |
| 业务弹窗与命令式弹出 | [函数式弹窗使用规范](../standards/fn-component-gen.md) |
| 新增依赖或选择脚手架 | [依赖白名单](../standards/dependency-allowlist.md) |

## 固定技术栈

| 层 | 要求 |
|---|---|
| 框架 | Vue 3，组件使用 Composition API 与 `<script setup lang="ts">` |
| 语言 | TypeScript，保留独立类型检查 |
| 组合式工具 | VueUse，安装 `@vueuse/core`，通用逻辑优先复用适用 API |
| 开发与构建 | Vite，使用原生集成 Rolldown 的稳定版本（从 Vite 8 起） |
| 代码检查 | Biome，使用本地锁定的 `@biomejs/biome` 与项目配置 |
| 样式与 UI | 每个适用项目使用 Tailwind CSS v4，第三方 UI 组件框架仅使用 Reka UI |
| 弹窗 | 使用 `@stardev/fn-component-gen` 调用，Reka UI 提供弹窗原语 |

使用 Vite 的原生 Rolldown 管线，定制打包选项写在 `build.rolldownOptions`。新配置禁止使用 `build.rollupOptions` 或以 `rolldown-vite` 别名替换正式 Vite 包。选择插件时核对当前 Vite 与 Rolldown 兼容性，安装前核对本地及容器构建环境的 Node.js 版本要求。 [Vite 8 发布说明](https://vite.dev/blog/announcing-vite8) · [Vite 构建配置](https://vite.dev/config/build-options)

## 初始化和自检

在目标前端目录使用 Vite 的 `vue-ts` 模板初始化。安装前检查模板生成的直接依赖与 [白名单](../standards/dependency-allowlist.md)，再按 [前端配置基线](../standards/frontend-config.md) 核对 npm 脚本、工具版本、锁文件和各项配置。日常开发沿用项目配置，调整公共配置前先按基线核对。

| 层级 | 命令 | 何时运行 |
|---|---|---|
| 快 | `npm run lint`（`biome check .`） | 每次完成一轮前端改动后，作为秒级反馈目标 |
| 中 | `npm run typecheck`（`vue-tsc --build`，增量） | 一个任务完成时及提交前，可用 `npm run check` 同时跑快检和类型检查 |
| 全 | 冷启动环境中运行 `npm run check` | CI。按锁文件安装，检查整个前端目录，并执行项目要求的构建和行为测试 |

- CI 的冷启动检查从干净检出开始，且不恢复 `.tsbuildinfo`。如果运行器无法保证缓存为空，使用 `npm run lint` 和 `npm run typecheck -- --force` 强制重新检查项目引用，再执行 CI 的构建与测试步骤。缓存位置与测量方式见 [Vue 与 TypeScript 编码](../standards/vue-typescript.md#增量配置)。 [TypeScript 构建命令](https://www.typescriptlang.org/docs/handbook/project-references.html#build-mode-for-typescript)
- 使用基线 `biome.json` 检查业务源码与项目配置，验证 Vue SFC 和 Tailwind 入口实际被解析。显式 `any` 与 `@ts-ignore` 的检查结果必须为失败。
- Biome 自检默认只读，可用项目本地 CLI 执行 `biome check <路径>` 定位问题，修复后重新运行完整自检。Vue 语义、目录和依赖规则中工具未覆盖的部分按对应正文评审。 [Biome CLI](https://biomejs.dev/reference/cli/#biome-check)
- 前端新建和迁移验收还需执行 `vite build`。功能改动按任务验证实际交互和接口行为。

## 既有项目与视觉选择

- 局部维护先核对清单、锁文件及局部规则。已具备的检查按分层流程执行，缺少检查的存量项目执行现有验证并记录缺项。技术栈迁移按明确范围安排，`ranxin-view/web` 的历史 React 实现沿用局部规则。新增直接依赖一律先核对白名单。
- 已有视觉约定直接沿用，同组多套适用设计尚未选定时按 [设计选用约定](../guides/rule-visualization.md) 讨论。历史视觉样张中的旧版工具配置以现行前端规范为准。
