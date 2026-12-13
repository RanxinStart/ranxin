# 弹窗层级问题修复方案 (Popup Z-Index Fix)

> **问题编号**：YG-2026-07-001
> **发现时间**：2026-07-25
> **修复时间**：2026-07-25
> **影响范围**：`src/popup/Popup/ContextMenu/ContextMenu.vue`
> **状态**：✅ 已修复

---

## 1. 问题描述

### 1.1 现象

详情页（`n-drawer`）打开后，在图片上右键弹出的 `ContextMenu` 菜单被详情页遮挡，无论怎么调 `z-index` 都无效。菜单后方还出现一层半透明蒙层，视觉上非常难看。

### 1.2 复现步骤

1. 打开游戏库
2. 点击任意游戏卡片打开详情页（`n-drawer` 滑出）
3. 在详情页的图片上右键
4. 期望：右键菜单显示在详情页**上方**
5. 实际：右键菜单被详情页**遮挡**，且菜单后方有半透明蒙层

---

## 2. 根因分析

### 2.1 直接原因

`ContextMenu.vue` 是**唯一**没有使用 `n-modal` 的弹窗组件。其它弹窗（`AddImage`、`RadioGroup`、`ImagePreview`、`WindowsDialog`）都用 `n-modal`，会被 Naive UI 自动 Teleport 到 `<body>` 并管理 z-index。

而 `ContextMenu.vue` 用裸 `<div class="fixed inset-0 z-[3000]">`，它通过 `useFunctionComponent`（组件继承模式）被渲染在 [`IndexLayout.vue:8`](../../src/layouts/IndexLayout.vue) 的 `<div style="transform: translateZ(0)">` 内部。

### 2.2 根本原因：堆叠上下文（Stacking Context）

`transform: translateZ(0)` 会创建一个新的**堆叠上下文**。这意味着：

- ContextMenu 即使设置 `z-[3000]`，其 z-index 只在该堆叠上下文**内部**生效
- `n-drawer` 被 Naive UI Teleport 到 `<body>` 下，是另一个独立的堆叠上下文
- 所以 Drawer 整体层级高于 `transform` 容器，ContextMenu 永远被 Drawer 盖住

### 2.3 多余蒙层的成因

那层"多余的蒙层"其实是 Drawer 的半透明遮罩。因为 ContextMenu 被困在 Drawer 下方，Drawer 的半透明遮罩盖在 ContextMenu 上造成的视觉错觉。

### 2.4 排查过程

| 弹窗组件 | 实现方式 | Teleport | 层级机制 | 是否正常 |
|---|---|---|---|---|
| AddImage | `n-modal` | 自动到 body | Naive UI 管理 | 正常 |
| RadioGroup | `n-modal` | 自动到 body | Naive UI 管理 | 正常 |
| ImagePreview | `n-modal` | 自动到 body | Naive UI 管理 | 正常 |
| WindowsDialog | `n-modal` | 自动到 body | Naive UI 管理 | 正常 |
| **ContextMenu** | **裸 div** | **无** | **硬编码 z-index（被困住）** | **被遮挡** |

**判断方法**：项目中所有函数式弹窗都应使用 `n-modal` 或显式 `<Teleport to="body">`。若有弹窗用裸 div 且出现在 `transform` / `filter` / `perspective` / `will-change` 容器内，必然会被遮挡。

---

## 3. 修复方案

### 3.1 选型

**方案一**：用 `n-modal`，由 Naive UI 自动管理 Teleport 与 z-index
**方案二**：用 `<Teleport to="body">` 包裹弹窗内容，使其脱离 `transform` 堆叠上下文

由于 `ContextMenu` 需要完全自定义 UI（跟随鼠标位置、无遮罩、点击外部关闭），方案二更合适。

### 3.2 修复代码

```vue
<!-- src/popup/Popup/ContextMenu/ContextMenu.vue -->
<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="fixed inset-0 z-[99999]"
      @click="close(null)"
      @contextmenu.prevent="close(null)"
      @wheel="close(null)"
    >
      <div
        class="fixed bg-[var(--color-bg-panel)] border border-[var(--color-border-purple-4)] rounded-lg shadow-xl py-1 min-w-[160px]"
        :style="{ left: x + 'px', top: y + 'px' }"
        @click.stop
      >
        <button
          v-for="item in options"
          :key="String(item.key)"
          class="w-full text-left px-4 py-2 text-sm text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-bg-pink)] hover:text-[var(--color-primary-light)]"
          @click="handleSelect(item.key, item)"
        >
          {{ item.label }}
        </button>
      </div>
    </div>
  </Teleport>
</template>
```

### 3.3 关键变更

1. 外层包裹 `<Teleport to="body">`，使内容传送到 `<body>`，脱离 `transform` 堆叠上下文
2. z-index 从 `z-[3000]` 改为 `z-[99999]`，与项目内 `MapsTab` 的 `event-tooltip` 保持一致，确保高于 Drawer（2000+）和 TitleBar（10000）

---

## 4. 验证

### 4.1 验证步骤

1. ✅ 打开游戏库
2. ✅ 点击游戏卡片打开详情页（`n-drawer` 滑出）
3. ✅ 在详情页的图片上右键
4. ✅ 右键菜单显示在详情页**上方**
5. ✅ 菜单后方**无多余蒙层**
6. ✅ 点击菜单项正常触发回调
7. ✅ 点击菜单外部正常关闭
8. ✅ 滚轮滚动正常关闭

### 4.2 回归测试

- ✅ 在非详情页状态下右键，菜单正常显示
- ✅ 多次右键不产生残留 DOM
- ✅ 关闭详情页后再右键，菜单正常显示

---

## 5. 经验总结

### 5.1 调试 z-index 失效的正确姿势

**[NEVER]** 发现 z-index 失效时，**禁止**盲目调高数值。必须按以下步骤排查：

1. 打开浏览器 DevTools，选中弹窗元素
2. 沿祖先链向上检查，查找是否存在创建堆叠上下文的 CSS 属性（`transform` / `filter` / `perspective` / `will-change` / `opacity` < 1 等）
3. 若找到，确认弹窗是否被 Teleport 到该容器之外
4. 若未被 Teleport，加 `<Teleport to="body">` 包裹

### 5.2 项目内既有先例

[`src/views/tools/cirno-mod/components/tabs/MapsTab.vue:1081`](../../src/views/tools/cirno-mod/components/tabs/MapsTab.vue) 已有相同模式的注释：

```vue
<!-- 确认对话框（Teleport 到 body 避免 z-index/overflow 问题） -->
<teleport to="body">
  <div v-if="confirmVisible" class="confirm-overlay" @click.self="cancelTeleport">
    ...
  </div>
</teleport>
```

后续新增浮层组件**必须**遵循此模式。

### 5.3 升级到 Prime Directives

本次问题已升级到 [AGENTS.md](../../AGENTS.md) 的 Prime Directives #1、#2、#3：

1. **[ALWAYS]** 所有函数式弹窗组件**必须**使用 `n-modal` 或显式 `<Teleport to="body">`
2. **[NEVER]** **严禁**在 `<FunctionGenView />` 的祖先链上使用 `transform` / `filter` / `perspective` / `will-change`
3. **[ALWAYS]** 自定义 Teleport 弹窗的 z-index **必须**为 `99999`

---

## 6. 相关文件

- [`src/popup/Popup/ContextMenu/ContextMenu.vue`](../../src/popup/Popup/ContextMenu/ContextMenu.vue)：修复点
- [`src/layouts/IndexLayout.vue`](../../src/layouts/IndexLayout.vue)：`transform: translateZ(0)` 容器
- [`src/views/tools/cirno-mod/components/tabs/MapsTab.vue`](../../src/views/tools/cirno-mod/components/tabs/MapsTab.vue)：既有 Teleport 先例
- [`docs/standards/popup-system.md`](../standards/popup-system.md)：弹窗系统规范（已更新）
- [`AGENTS.md`](../../AGENTS.md)：Prime Directives 已升级
