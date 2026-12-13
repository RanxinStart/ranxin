# 函数式组件生成器 (Fn Component Gen)

## 工作区版本

从 stardev 的 `v2` 提交 `dd9ef4870ee357fb37c6566ffc3a7dc0508a1abf` 导入。包内保留 Vue peer 约束，构建和 DOM 测试依赖由本目录的 `bun.lock` 固定。执行 `bun install --frozen-lockfile` 后运行 `bun run test`，先生成库和类型声明，再验证宿主登记和弹窗生命周期。无需原仓库或全局 jsdom。

本模块提供了一组用于在 Vue 应用中以函数式方式调用组件的工具。v0.3 起，弹窗通过 `viewId` 路由到具名宿主：同一应用可以有多个 `<FunctionGenView view-id="...">`，调用方指定把弹窗投到哪个宿主；未指定或宿主不存在时回退到 body 挂载。

## 功能特性

### 弹窗可见性控制

- `usePopupVisible()` - 获取当前弹窗组件的可见状态（`Ref<boolean>`）
- `usePopupMethods()` - 获取弹窗的确认和关闭方法
- `usePopupAll()` - 获取弹窗的所有状态和方法（可见性 + 操作方法）

### 函数式组件处理

- `useFunctionComponent()` - 用于函数式调用组件的核心工具

### 渲染容器

- `FunctionGenView` - 用于在模板中渲染函数式组件的容器组件

### 插件管理

- `setPlugin()` - 设置需要应用到函数式组件的 Vue 插件

## 两种渲染路径

弹窗按 `viewId` 决定渲染路径：宿主已注册 → 走对应 `<FunctionGenView>`；未注册 → 回退 body 挂载。两条路径可以共存。

### 1. 回退模式：直接创建 App（宿主未注册时）

**特点**：

- 自动创建新的 Vue App 实例
- 自动挂载到动态创建的 DOM 元素
- 支持通过 `setPlugin` 配置全局插件
- 适合需要隔离上下文的独立组件

**使用方式**：

```vue
<template>
  <div>
    <button @click="openPopup">打开弹窗</button>
  </div>
</template>

<script setup lang="ts">
import { useFunctionComponent, setPlugin } from "@stardev/fn-component-gen";
import { SomePlugin } from "some-plugin";

// 设置需要应用到函数式组件的插件
setPlugin(SomePlugin);

const openPopup = async () => {
  useFunctionComponent({
    component: await import("./Popup.vue").default,
    props: {},
  }).then((result) => {
    // 弹窗调用confirm返回的结果
    console.log(result);
  });
};
</script>
```

### 2. FunctionGenView 宿主模式（推荐）

**特点**：

- 不创建新的 Vue App 实例，复用当前应用上下文
- 可以直接继承当前应用的 Vue 实例，无需额外配置
- 通过组件继承方式渲染，性能更好
- 适合在同一应用内频繁调用的组件
- 可在模板中直接放置，自动管理渲染

**使用方式**：

```vue
<!-- 主应用 App.vue -->
<template>
  <div id="app">
    <!-- 将 FunctionGenView 放置在应用的适当位置 -->
    <FunctionGenView />
    <!-- 其他应用内容 -->
    <SomeComponent />
  </div>
</template>

<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
</script>
```

```vue
<!-- 调用组件 SomeComponent.vue -->
<template>
  <div>
    <button @click="openPopup">打开弹窗</button>
  </div>
</template>

<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";

const openPopup = async () => {
  useFunctionComponent({
    component: await import("./Popup.vue").default,
    props: {},
  }).then((result) => {
    // 弹窗调用confirm返回的结果
    console.log(result);
  });
};
</script>
```

## 弹窗组件开发

无论使用哪种模式，弹窗组件的开发方式相同：

```vue
<!-- 弹框组件 Popup.vue -->
<template>
  <div v-if="visible">
    <div>弹窗内容</div>
    <button @click="onFormSubmit">确认</button>
    <button @click="close">取消</button>
  </div>
</template>
<script setup lang="ts">
import { usePopupVisible, usePopupMethods } from "@stardev/fn-component-gen";

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();

function onFormSubmit() {
  confirm({ data: "提交的数据" });
}
</script>
```

## 两种模式的区别

| 特性       | 直接创建 App 模式        | FunctionGenView 组件继承模式 |
| ---------- | ------------------------ | ---------------------------- |
| Vue 实例   | 新建独立实例             | 复用当前应用实例             |
| DOM 挂载   | 动态创建 DOM 元素        | 使用组件模板渲染             |
| 插件支持   | 通过 setPlugin 配置      | 继承当前应用的插件           |
| 上下文隔离 | 完全隔离                 | 共享当前应用上下文           |
| 性能       | 略低（创建新实例）       | 更高（复用现有实例）         |
| 适用场景   | 独立组件、需要隔离上下文 | 应用内部组件、频繁调用       |

## 多宿主（v0.3 新增）

`<FunctionGenView>` 通过 `view-id` 声明宿主，默认值为 `default`（老代码无需改动）：

```vue
<!-- 同一应用内多个宿主 -->
<FunctionGenView />
<FunctionGenView view-id="window-a" />
<FunctionGenView view-id="window-b" />
```

```ts
// 把弹窗投到指定宿主
useFunctionComponent({ component: Popup, viewId: "window-b" });
// 不传 viewId → 'default' 宿主
useFunctionComponent({ component: Popup });
```

规则：

- `viewId` 是模块级全局命名空间，不是每个 Vue App 一份。同页多实例（微前端 / iframe 外挂）时必须保证 id 全局唯一。
- 目标宿主未注册：开发环境 `console.warn`，并回退到 body 挂载（不会中断功能）；生产环境静默回退。
- 重复 `viewId`：后注册者被忽略并告警，弹窗只渲染一份。
- 宿主卸载：自动注销订阅，并把名下所有弹窗以 `"view-unmounted"` 拒绝，避免调用方 `await` 永久挂起。
- 宿主容器是普通 `<section data-fn-view-id="...">`，渲染在其 DOM 位置。弹窗若用 `fixed` 遮罩会盖住整个页面；要让遮罩只覆盖宿主，请在弹窗组件内使用 `absolute inset-0`，并确保宿主本身有定位上下文。

## 注意事项

1. 路由变化（`popstate`）时，所有打开的弹窗都会以 `"back"` 关闭
2. 使用 `usePopupVisible()`、`usePopupMethods()` 和 `usePopupAll()` 时，必须在通过 `useFunctionComponent()` 调用的组件内部使用
3. `confirm()` / `close()` 幂等：重复调用只有第一次生效，不会二次结算 Promise
4. 为了避免内存泄漏，确保在不需要弹窗时正确调用 `close()` 或 `confirm()` 方法
5. 宿主模式下 `setPlugin` 不会生效，插件需要在主应用中通过 `app.use()` 安装

## Q&A

1. 如何获取弹窗组件的 Props 类型？

   > 弹窗组件的 Props 类型可以通过 `FnComponentProps` 工具类型获取

   ```ts
   import type { FnComponentProps } from "@stardev/fn-component-gen";

   type PopupProps = FnComponentProps<typeof import("./Popup.vue").default>;
   ```

2. 能否在组件继承模式下使用 `setPlugin` 配置插件？
   > 不能
3. 能否同时使用回退模式和 FunctionGenView 宿主模式？
   > 可以。宿主已注册的 id 走宿主，未注册的 id 自动回退 body 挂载，两者并存。
