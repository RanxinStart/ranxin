# 组件选型策略 (Component Selection Preferences)

> 本文档定义 YouGuan 项目中 UI 组件的选型偏好。新建组件时**推荐**遵循本策略。

---

## 1. 选型决策矩阵

| 场景 | 使用 | 原因 |
|------|------|------|
| 弹窗 / 抽屉 / 浮层 | **naive-ui**（`n-modal` / `n-drawer`） | 自动 Teleport 到 body，自动管理 z-index，避免堆叠上下文陷阱 |
| 按钮 / 输入框 / 标签等表单元素 | **Tailwind 原生**（`<button>` / `<input>`） | 轻量，无样式依赖，可自由定制 |
| Switch / Listbox 等无样式交互组件 | **@headlessui/vue** | 无强样式，可自由定制，提供焦点管理与无障碍 |
| 图标 | **RIcon** 包裹 `@vicons` | 通过 `fill: currentColor` 继承父元素颜色 |
| 右键菜单 / 自定义浮层 | **`<Teleport to="body">` + 自定义 div** | 需要完全自定义 UI，naive-ui 无合适组件 |
| 消息提示 | **`useMessage()`**（naive-ui） | 全局 toast，需 `n-message-provider` 包裹 |
| 确认对话框 | **`usePopupWindowsDialog`** | 自定义 Dialog，避免 `window.confirm` 样式失控 |

---

## 2. 严禁事项

### 2.1 禁止用 Headless UI 的 Dialog

**[PROHIBITED]** **严禁**用 `@headlessui/vue` 的 `Dialog` + `TransitionRoot` + `Teleport` 实现弹窗。

**原因**：
- `@stardev/fn-component-gen` 将弹窗渲染在 app DOM 树内部
- Headless UI 的 `Dialog` 需要 `<Teleport to="body">` 才能正常显示遮罩
- `Teleport` + `TransitionRoot` 动画会失效
- naive-ui 自带 portal 机制，不需要额外 Teleport

```vue
<!-- ❌ 禁止：动画失效，遮罩层级问题 -->
<Teleport to="body">
  <TransitionRoot :show="visible" as="template">
    <Dialog>...</Dialog>
  </TransitionRoot>
</Teleport>

<!-- ✅ 正确 -->
<n-modal v-model:show="visible">
  <div>内容</div>
</n-modal>
```

### 2.2 禁止裸用 @vicons 图标

```vue
<!-- ❌ 错：SVG 填充默认黑色 -->
<LogoGameControllerB class="w-[30px] h-[30px]" />

<!-- ✅ 对：RIcon 通过 fill: currentColor 继承颜色 -->
<RIcon :icon="LogoGameControllerB" :size="30" />
```

### 2.3 禁止用 window.confirm / window.alert

**[PROHIBITED]** **严禁**使用浏览器原生 `window.confirm` / `window.alert` / `window.prompt`。

**原因**：
- 样式与项目主题不一致
- 无法控制层级（可能被应用窗口遮挡）
- 无法国际化

**替代方案**：

```typescript
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";

const result = await usePopupWindowsDialog({
  title: "确认删除",
  content: "确定要删除这个游戏吗？此操作不可恢复。",
});
if (result?.confirmed) {
  // 用户确认
}
```

---

## 3. 自动导入机制

### 3.1 `src/components/` 自动导入

通过 `unplugin-vue-components` 配置，`src/components/` 下的组件**自动导入**，无需手动 import：

```vue
<template>
  <!-- 直接使用，无需 import -->
  <RIcon :icon="SomeIcon" :size="30" />
  <RImage :src="imageSrc" />
</template>
```

### 3.2 业务组件需手动 import

`src/views/<module>/components/` 下的业务组件**必须**手动 import：

```vue
<script setup lang="ts">
import GameDetailsCard from "./GameDetailsCard.vue";
import ProgressBar from "./ProgressBar.vue";
</script>
```

---

## 4. Tailwind CSS 选型决策

详见 [`docs/standards/tailwind.md`](../standards/tailwind.md)。

核心原则：
1. 样式优先用 Tailwind 工具类
2. 动画 / 多层 gradient / 伪元素 content / 滚动条样式用 `<style scoped>`
3. 3 次以上复用才提取到 `tailwindStyle`
4. 颜色必须用 CSS 变量

---

## 5. 颜色变量使用

所有颜色**必须**使用 `src/assets/style/variable.scss` 中的 CSS 变量，**禁止**硬编码。

```vue
<!-- ✅ 正确 -->
<div class="bg-[var(--color-bg-deep)] border-[var(--color-border-purple)]">
  <span class="text-[var(--color-primary-light)]">文本</span>
</div>

<!-- ❌ 错误：禁止硬编码 -->
<div class="bg-[#0e0e1a] border-[rgba(147,112,219,0.15)]">
  <span class="text-[#ffb7c5]">文本</span>
</div>
```

完整颜色变量清单见 [`DEVELOPMENT.md`](../../DEVELOPMENT.md) 的"颜色变量规范"章节。
