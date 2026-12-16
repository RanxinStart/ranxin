# Vue 与 TypeScript 编码规范

适用于 Vue 前端。交付命令见 [前端技术规范](../preferences/frontend.md#初始化和自检)。Biome 和类型检查未覆盖的约束通过代码评审核对。

## Vue 单文件组件

- 只使用 `<script setup lang="ts">` 和 Composition API，禁用 Options API。组件参数用 `defineProps<Props>()`，事件用 `defineEmits<Emits>()` 或具名元组类型声明。需要默认值时用当前 Vue 版本支持的类型声明默认值写法。
- 自建可变响应式状态统一使用 `ref`，对象状态也用 `ref`。消费现有 composable、组件或库返回的响应式对象时保留其接口。
- `v-for` 必须绑定稳定且同级唯一的 `:key`，`<template v-for>` 的 `:key` 写在 `<template>` 上。禁止同一元素同时使用 `v-if` 和 `v-for`。过滤列表用 `computed`，控制列表显隐时将 `v-if` 放到外层。
- 模板保持声明式。多条件派生、过滤、排序等抽成 `computed`，事件中的副作用抽成命名处理函数。
- 组件名与 `.vue` 文件名使用多词 PascalCase，例如 `BaseButton.vue`、`DeleteProjectPopup.vue`，新建根组件可用 `AppRoot.vue`。单个 SFC 最多 **300 行**，按文件物理行统计，超出时按职责拆分组件或 composable。存量超限文件在明确的重构范围内拆分。
- SFC 块顺序固定为 `<script setup lang="ts">` → `<template>` → 可选 `<style>`。局部样式使用条件见 [样式规范](frontend-styles.md)。
- 禁止将未经净化的内容交给 `v-html`。确需渲染富文本时，使用项目认可的净化方案处理最终 HTML，验证危险标签、属性与 URL 被拦截。新增净化依赖同样受 [白名单](dependency-allowlist.md) 约束。 [Vue 风格指南](https://vuejs.org/style-guide/rules-essential.html) · [Vue 安全指南](https://vuejs.org/guide/best-practices/security.html)

## TypeScript 约束

- 生效的 `tsconfig` 开启 `strict`、`noUncheckedIndexedAccess` 和 `verbatimModuleSyntax`。按 `undefined` 处理索引可能缺失的项。纯类型使用 `import type` / `export type`。
- 禁止显式或隐式 `any`。边界数据用 `unknown` 并收窄；确需压制一条诊断时，紧贴该行使用带具体原因的 `@ts-expect-error`，禁用 `@ts-ignore`。依赖升级后若诊断消失，移除该指令。
- DTO、VO 的命名及存放位置见 [前端结构](backend-frontend-structure.md) 的 Vue 3 章节。
- 应用源码统一使用 `@/` 指向 `src/`，在 Vite `resolve.alias` 和生效的 TypeScript `paths` 中指向同一目录。跨目录引用使用 `@/components/...`、`@/composables/...` 或 `@/assets/...` 等，同目录紧邻文件使用 `./`。禁止向上穿越的相对路径，包括 `../../../`。第三方包继续使用包名。 [Vite 别名](https://vite.dev/config/shared-options.html#resolve-alias) · [TypeScript 配置参考](https://www.typescriptlang.org/tsconfig/)

## 增量配置

- 使用 [前端配置基线](frontend-config.md#typescript) 的项目引用与严格配置。应用与构建侧分别使用自己的 `tsBuildInfoFile`，忽略规则和有效配置核对集中在该文档。CI 冷启动检查按 [分层自检](../preferences/frontend.md#初始化和自检) 执行。
- 只有改动增量配置或验证性能主张时，才在同一机器、锁文件和代码基线下分别多次测量无缓存首跑、未修改重跑及代表性小改动重跑，记录命令、时间中位数和修改范围。是否提速及提速幅度以各项目实测为准。 [TypeScript 增量选项](https://www.typescriptlang.org/tsconfig/incremental.html) · [构建信息路径](https://www.typescriptlang.org/tsconfig/tsBuildInfoFile.html)
