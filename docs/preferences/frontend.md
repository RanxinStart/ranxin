# 前端技术偏好

> 本文档记录 Ranxin Dimension 项目的前端技术选型偏好，供 AI 助手和协作者参考。

## 框架偏好

| 维度 | 偏好 | 备注 |
|---|---|---|
| **框架** | Vue 3 | 偏好 Vue 3 的写法（Composition API） |
| **构建工具** | Vite（最新版本） | 始终跟进最新稳定版 |
| **CSS 方案** | Tailwind CSS | — |
| **工具库** | VueUse | 优先使用 VueUse 提供的 composable |
| **语言** | TypeScript | 所有 Vue 3 项目使用 `<script setup lang="ts">` |

## 编码风格

### Composition API 优先

始终使用 `<script setup>` 语法，不使用 Options API：

```vue
<script setup lang="ts">
import { ref, computed } from 'vue'
import { useStorage } from '@vueuse/core'

const count = ref(0)
const doubled = computed(() => count.value * 2)
</script>
```

### Composable 组织

- 业务逻辑封装为 `composables/useXxx.ts`
- 优先使用 VueUse 已有的 composable（如 `useStorage`、`useFetch`、`useDark` 等）
- 自定义 composable 遵循 `use` 前缀命名规范

### Tailwind CSS 使用

- 优先使用 Tailwind 工具类，减少自定义 CSS
- 复杂或重复的样式组合可抽取为 `@apply` 组件类
- 响应式设计使用 Tailwind 断点（`sm:`, `md:`, `lg:` 等）

## 项目初始化

新建 Vue 3 前端项目时的标准配置：

```bash
# Vite 初始化（使用最新版本）
npx -y create-vite@latest ./ --template vue-ts

# 安装核心依赖
npm install @vueuse/core vue-router@4

# 安装 Tailwind CSS
npm install -D tailwindcss @tailwindcss/vite
```

## UI 组件库

暂无固定偏好，可按项目需求选择（如 Naive UI、Element Plus、Headless UI 等）。

## 现有子系统前端栈参考

| 子系统 | 前端栈 | 说明 |
|---|---|---|
| ranxin-view | React 19 + Vite | 历史选型，非偏好 |
| ranxin-agent-memory | Vue 3 + Naive UI + Tailwind + Vite | 符合偏好 |
| ranxin-tools (规划中) | Vue 3 + Tailwind + VueUse + Vite | 完全符合偏好 |
