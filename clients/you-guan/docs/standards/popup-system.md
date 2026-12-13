# 弹窗系统规范 (Popup System Standards)

> 本文档定义 YouGuan 项目的弹窗/抽屉/浮层系统规范。所有 `src/popup/**` 下的组件**必须**遵守本规范。
>
> 违反本规范会导致层级遮挡、Promise 永远 pending、状态丢失等严重问题。

---

## 1. 函数式弹窗机制 (`@stardev/fn-component-gen`)

### 1.1 两种渲染模式

| 模式 | 触发条件 | 特点 |
|------|----------|------|
| 直接创建 App 模式 | 应用中**无** `<FunctionGenView />` | 新建独立 Vue 实例，动态创建 DOM，完全隔离上下文 |
| 组件继承模式（本项目使用） | 应用中**有** `<FunctionGenView />` | 复用当前应用实例，渲染到 `<FunctionGenView />` 位置 |

**本项目使用组件继承模式**，`<FunctionGenView />` 位于 [`src/layouts/IndexLayout.vue:38`](../../src/layouts/IndexLayout.vue)。

### 1.2 弹窗组件开发模式

```vue
<!-- MyPopup.vue -->
<template>
  <n-modal v-model:show="visible">
    <div>内容</div>
    <button @click="handleConfirm">确认</button>
    <button @click="handleClose">取消</button>
  </n-modal>
</template>

<script lang="tsx" setup>
import { usePopupAll } from "@stardev/fn-component-gen";

const { visible, confirm, close } = usePopupAll();

const handleConfirm = () => {
  confirm({ data: "提交的数据" }); // ✅ 必须 confirm/close 关闭
};

const handleClose = () => {
  close(null); // ✅ 必须 close 关闭
};
</script>
```

```typescript
// index.ts
import { useFunctionComponent, FnComponentProps } from "@stardev/fn-component-gen";
import MyPopup from "./MyPopup.vue";

type TMyPopupProps = Partial<FnComponentProps<typeof MyPopup>>;
type TMyPopupResult = { data: string };

export function usePopupMyPopup(props: TMyPopupProps): Promise<TMyPopupResult> {
  return useFunctionComponent({ component: MyPopup, props }) as Promise<TMyPopupResult>;
}
```

### 1.3 关键约束

- **[ALWAYS]** 组件内通过 `usePopupAll()` 获取 `{ visible, confirm, close }`
- **[NEVER]** **禁止**通过 `visible.value = false` 直接关闭弹窗（会导致 Promise 永远 pending）
- **[ALWAYS]** 关闭**必须**走 `close(null)` 或 `confirm(payload)`
- **[ALWAYS]** `index.ts` 中**必须**用 `useFunctionComponent` 封装为 Promise
- **[NEVER]** **禁止**用 `window.confirm` / `window.alert`，必须用 `usePopupWindowsDialog`

---

## 2. 弹窗实现方式选型

### 2.1 必须用 `n-modal` 或 `<Teleport to="body">`

| 实现方式 | 适用场景 | z-index 管理 |
|----------|----------|--------------|
| `n-modal`（推荐） | 普通弹窗、对话框 | Naive UI 自动管理，自动 Teleport 到 body |
| `n-drawer` | 抽屉（详情页、侧边栏） | Naive UI 自动管理，自动 Teleport 到 body |
| `<Teleport to="body">` + 自定义 div | 需要完全自定义 UI 的浮层（右键菜单、tooltip） | **必须**手动设置 `z-[99999]` |
| **裸 div**（禁止） | — | 会被堆叠上下文困住，**禁止使用** |

### 2.2 现有弹窗清单

| 组件 | 实现方式 | 说明 |
|------|----------|------|
| `AddImage` | `n-modal` | 添加图片（剪贴板粘贴） |
| `ImagePreview` | `n-modal` | 图片预览（缩放、拖动） |
| `RadioGroup` | `n-modal` | 单选应用列表 |
| `WindowsDialog` | `n-modal` | 自定义对话框 |
| `ContextMenu` | `<Teleport to="body">` + z-99999 | 右键菜单（脱离堆叠上下文） |
| `GameDetails` | `n-drawer` | 游戏详情页（宽度 960） |

### 2.3 ContextMenu 实现范式

```vue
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
        <!-- 菜单项 -->
      </div>
    </div>
  </Teleport>
</template>
```

---

## 3. 堆叠上下文陷阱（核心红线）

### 3.1 哪些 CSS 属性会创建堆叠上下文

| CSS 属性 | 触发条件 |
|----------|----------|
| `transform` | 任何值（包括 `none` 之外的所有值，如 `translateZ(0)`） |
| `filter` | 任何值（包括 `none` 之外的所有值） |
| `perspective` | 任何值 |
| `will-change` | 值为 `transform` / `filter` / `perspective` 等 |
| `position` | `fixed` / `sticky`（部分浏览器） |
| `opacity` | 小于 1 |
| `z-index` | 配合 `position` 非 `static` |
| `mix-blend-mode` | 非 `normal` |
| `isolation` | `isolate` |

### 3.2 为什么堆叠上下文会困住弹窗

`<FunctionGenView />` 渲染在 [`IndexLayout.vue:8`](../../src/layouts/IndexLayout.vue) 的根容器内：

```html
<div class="flex flex-col h-screen overflow-hidden" style="transform: translateZ(0)">
  ...
  <FunctionGenView />  <!-- 弹窗渲染在这里 -->
</div>
```

由于 `transform: translateZ(0)` 创建了堆叠上下文：

- 内部元素的 `z-index` 只在该上下文内有效
- `n-drawer` / `n-modal` 被 Naive UI Teleport 到 `<body>`，是独立堆叠上下文
- **被困在 transform 容器内的弹窗，无论 z-index 多高，都会被 body 下的 Drawer 遮挡**

### 3.3 解决方案

**方案一（推荐）**：用 `n-modal`，由 Naive UI 自动 Teleport 与管理 z-index

**方案二**：用 `<Teleport to="body">` 显式脱离堆叠上下文：

```vue
<Teleport to="body">
  <div v-if="visible" class="fixed inset-0 z-[99999]">
    <!-- 弹窗内容 -->
  </div>
</Teleport>
```

### 3.4 调试 z-index 失效的正确姿势

**[NEVER]** 发现 z-index 失效时，**禁止**盲目调高数值。必须按以下步骤排查：

1. 打开浏览器 DevTools，选中弹窗元素
2. 沿祖先链向上检查，查找是否存在创建堆叠上下文的 CSS 属性（`transform` / `filter` / `perspective` / `will-change` / `opacity` < 1 等）
3. 若找到，确认弹窗是否被 Teleport 到该容器之外
4. 若未被 Teleport，加 `<Teleport to="body">` 包裹

---

## 4. z-index 规范

| 用途 | z-index | 说明 |
|------|---------|------|
| 普通内容层级 | 0~10 | 页面内部层级 |
| TitleBar | 10000 | 顶部标题栏 |
| n-drawer / n-modal | 2000+（Naive UI 自动管理） | 弹窗遮罩与内容 |
| 自定义 Teleport 弹窗 | **99999** | 必须高于 Drawer 和 TitleBar |
| MapsTab event-tooltip | 99999 | 已有先例，保持一致 |
| MapsTab confirm-overlay | 9999 | 确认对话框 |

**[ALWAYS]** 新增自定义 Teleport 弹窗**必须**用 `z-[99999]`，与项目内既有约定保持一致。

---

## 5. ContextMenu 用法范例

### 5.1 基础用法

```typescript
import { usePopupContextMenu } from "@/popup/Popup/ContextMenu";

async function showContextMenu() {
  const result = await usePopupContextMenu({
    options: [
      {
        label: "删除",
        key: "delete",
        props: {
          async onClick() {
            // 点击菜单项时的副作用
            await removeFile(path);
          },
        },
      },
    ],
  });
  // result.selectedKey, result.selectedOption
}
```

### 5.2 在详情页中调用（层级陷阱场景）

```typescript
// GameDetails.vue 中右键图片
async function handelContextMenu(path: string) {
  await usePopupContextMenu({
    options: [
      {
        label: "置顶图片",
        key: "pin",
        props: {
          async onClick() {
            await props.gameItem.operation.pinImage(path);
          },
        },
      },
    ],
  });
}
```

由于 ContextMenu 已用 `<Teleport to="body">`，无需关心调用位置的堆叠上下文。

---

## 6. 常见错误与修复

| 错误现象 | 根因 | 修复 |
|----------|------|------|
| 弹窗被 Drawer 遮挡 | 用裸 div 实现，被困在 `transform` 堆叠上下文内 | 改用 `n-modal` 或 `<Teleport to="body">` |
| 弹窗后方有多余蒙层 | Drawer 遮罩盖在弹窗上（弹窗层级低于 Drawer） | 同上，将弹窗 Teleport 到 body 并设 z-99999 |
| 弹窗 Promise 永远 pending | 用 `visible.value = false` 关闭，未走 `close()` | 改用 `close(null)` 或 `confirm(payload)` |
| 弹窗状态丢失（关闭重开） | 状态存组件局部 ref | 改存 `GameItem` 实例字段 |
| 多个弹窗同时显示层级混乱 | 都用裸 div 实现，z-index 互相冲突 | 统一用 `n-modal`，由 Naive UI 管理层级 |

---

## 7. 相关文件

- [`src/popup/Popup/ContextMenu/ContextMenu.vue`](../../src/popup/Popup/ContextMenu/ContextMenu.vue)：右键菜单（已修复层级问题）
- [`src/popup/Popup/AddImage/AddImage.vue`](../../src/popup/Popup/AddImage/AddImage.vue)：n-modal 实现范例
- [`src/popup/Popup/ImagePreview/ImagePreview.vue`](../../src/popup/Popup/ImagePreview/ImagePreview.vue)：n-modal + 复杂交互范例
- [`src/popup/Drawer/GameDetails/GameDetails.vue`](../../src/popup/Drawer/GameDetails/GameDetails.vue)：n-drawer 详情页范例
- [`src/layouts/IndexLayout.vue`](../../src/layouts/IndexLayout.vue)：`<FunctionGenView />` 挂载位置
- [`docs/spac/popup-zindex-fix.md`](../spac/popup-zindex-fix.md)：2026-07 右键菜单层级问题修复方案
