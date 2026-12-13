# Naive UI → Headless UI 迁移计划

> **状态**：`[REFERENCE]` 部分已迁移
> **原始文档**：[`plans/1.NaiveToHeadless.md`](../../plans/1.NaiveToHeadless.md)（完整内容）
> **最后更新**：2026-07

---

## 1. 项目背景

本项目当前使用 Naive UI 作为组件库。计划将部分 Naive UI 组件迁移为 Headless UI（`@headlessui/vue`）+ Tailwind CSS 的方案，以实现完全可控的视觉定制。

**注意**：本计划为**历史性参考文档**，并非全部组件都需迁移。当前项目仍保留 Naive UI 用于弹窗（`n-modal` / `n-drawer`），这是有意为之的架构决策，详见 [`docs/standards/popup-system.md`](../standards/popup-system.md)。

---

## 2. 当前选型策略

根据 [`docs/preferences/component-selection.md`](../preferences/component-selection.md)：

| 场景 | 使用 |
|------|------|
| 弹窗 / 抽屉 / 浮层 | **naive-ui**（保留，不迁移） |
| 按钮 / 输入框 / 标签等表单元素 | **Tailwind 原生** |
| Switch / Listbox 等无样式交互组件 | **@headlessui/vue** |
| 图标 | **RIcon** 包裹 `@vicons` |
| 右键菜单 / 自定义浮层 | **`<Teleport to="body">` + 自定义 div** |

**关键约束**：弹窗**禁止**用 Headless UI 的 `Dialog`，详见 [`docs/preferences/component-selection.md` §2.1](../preferences/component-selection.md)。

---

## 3. 已迁移组件清单

| 组件 | 替代方案 | 状态 |
|------|----------|------|
| `n-switch` | `@headlessui/vue` 的 `Switch` | ✅ 已迁移 |
| `n-select` | `@headlessui/vue` 的 `Listbox` | ✅ 已迁移（详情页类型/语音选择） |
| `n-button` | Tailwind 原生 `<button>` | ✅ 已迁移 |
| `n-input` | Tailwind 原生 `<input>` | ✅ 已迁移 |
| `n-modal` / `n-drawer` | **保留 Naive UI**（架构决策） | ⏸️ 不迁移 |
| `n-message` | **保留 Naive UI** | ⏸️ 不迁移 |
| `n-menu` | **保留 Naive UI**（`RadioGroup` 弹窗内） | ⏸️ 不迁移 |

---

## 4. 完整迁移指南

完整的组件映射表、Headless UI 使用示例、纯 Tailwind 手写规范、迁移验证清单等，详见原始文档：

👉 [`plans/1.NaiveToHeadless.md`](../../plans/1.NaiveToHeadless.md)

---

## 5. 反向教训

> **[AUTO-REGISTRATION]** 2026-07 弹窗层级问题修复后，确认弹窗**不应**迁移到 Headless UI 的 `Dialog`。

| 教训 | 规避方式 |
|------|----------|
| Headless UI `Dialog` + `TransitionRoot` + `Teleport` 动画失效 | 弹窗必须用 `n-modal`，由 Naive UI 管理 Teleport 与 z-index |
| `@stardev/fn-component-gen` 渲染在 app DOM 树内，与 Headless UI Teleport 冲突 | 弹窗组件统一用 Naive UI，Headless UI 仅用于非弹窗交互组件 |

详见 [`docs/spac/popup-zindex-fix.md`](../spac/popup-zindex-fix.md)。
