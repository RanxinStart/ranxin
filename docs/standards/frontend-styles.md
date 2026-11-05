# 前端样式与 UI 组件规范

适用于按 [前端技术规范](../preferences/frontend.md) 新建或迁移的每个前端项目。使用 Tailwind CSS v4 和 Reka UI，视觉风格按项目的设计约定选用。

## Tailwind CSS v4

- 在 Vite 插件中配置 `@tailwindcss/vite`，在 `src/style.css` 写 `@import "tailwindcss";`，由应用入口加载。主题令牌使用 CSS 的 `@theme`。禁止新增 `tailwind.config.js`、其他旧式 Tailwind JS 配置及 PostCSS 配置。
- 禁用 v3 旧写法。`@tailwind` 指令改用 `@import "tailwindcss";`，`bg-opacity-*` 改用颜色透明度修饰符（如 `bg-black/50`），`flex-shrink-*` / `flex-grow-*` 改用 `shrink-*` / `grow-*`。
- 模板样式优先用工具类、断点及状态变体。禁止手动重排 class 字符串。涉及冲突时调整实际类或条件，避免整页纯排序变更。 [Tailwind Vite 安装](https://tailwindcss.com/docs/installation/using-vite) · [主题变量](https://tailwindcss.com/docs/theme) · [v4 升级指南](https://tailwindcss.com/docs/upgrade-guide)

## Tailwind 项目的复用顺序

本节适用于所有已配置 Tailwind CSS 的前端项目。

- 新增或修改界面时，先查找能提供同一用途、语义结构和交互的现有组件。有匹配组件时复用。没有匹配组件时，若至少两个使用处（含同页）满足这三项，且差异能用 props 或 slots 表达，则提取组件。组件内部继续使用 Tailwind 工具类。
- 页面整体布局、只使用一次的结构和仅工具类相同的片段保留在模板中。已有匹配组件或其他规范要求使用组件时，按对应规则执行。
- 主题令牌放在 `@theme`。全局基础样式及须在多个组件上统一生效的选择器规则放在样式入口或其导入文件。组件专属的选择器和关键帧按下节处理。

## Vue 局部样式

只有工具类和已有主题令牌难以清楚表达的组件专属样式才使用 `<style scoped>`，例如组件专用关键帧、复杂关系选择器、浏览器伪元素或必须命中的第三方 DOM 选择器。保持选择器与作用域尽可能小。全局令牌、全局基础规则及跨组件共享 CSS 放在样式入口或其导入文件。可用现有工具类表达的间距、颜色、排版和布局直接写工具类。

## Reka UI 与弹窗

- 第三方 UI 组件框架仅使用 `reka-ui`。交互、焦点、键盘和无障碍语义复用 Reka UI 原语，外观由 Tailwind v4 与项目主题实现。基础封装放在 `components/base/`。其他第三方 UI 框架受本规范禁止。
- 业务弹窗和命令式弹出使用 [`@stardev/fn-component-gen`](fn-component-gen.md) 调用，弹窗组件内部使用合适的 Reka UI 原语。危险操作遵循根规则，使用明确的确认和取消路径。 [Reka UI Dialog](https://reka-ui.com/docs/components/dialog) · [Reka UI Alert Dialog](https://reka-ui.com/docs/components/alert-dialog)
- 与当前页面按钮绑定的非模态导航展开可直接使用 Reka `Popover`。将触发器与内容一起声明，沿用其锚点定位、键盘关闭和焦点恢复。涉及业务表单、敏感数据或操作确认的弹窗统一走单宿主。 [Reka UI Popover](https://reka-ui.com/docs/components/popover)
