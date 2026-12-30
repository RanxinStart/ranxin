# 函数式弹窗使用规范与源码审查

Ranxin Vue 前端的业务弹窗和命令式弹出统一通过 `@stardev/fn-component-gen` 调用，组件放在 `src/popup/{type}/`。组件内部使用 Reka UI 原语；涉及控件外观或样式实现时再读 [前端样式规范](frontend-styles.md)。先查目标 `bun.lock` 的解析版本。单宿主、取消、端到端权限和结果校验是项目边界；下面的源码审查只记录 `0.2.4`（`ca736cf`），不要求其他版本复现旧报错或降级。 [npm 发布包](https://www.npmjs.com/package/@stardev/fn-component-gen/v/0.2.4)

## 接入模式

**[ALWAYS]** Ranxin 只允许 `FunctionGenView` 单宿主模式。每个应用在主应用根组件内、会随导航卸载的路由视图之外，挂载且只挂载一个 `<FunctionGenView />`。宿主挂载完成后才能调用 `useFunctionComponent`，所需插件由主应用通过 `app.use()` 注册。

**[NEVER]** 业务代码不得导入或调用 `setPlugin`，不得使用独立 App 挂载模式、无宿主回退或多个宿主。包入口在导入时访问 `window`，SSR 场景必须仅在客户端加载。 [Reka UI 受控 Dialog](https://reka-ui.com/docs/components/dialog)

| API | 用法 |
|---|---|
| `FunctionGenView` | 在已挂载的主应用根组件中放一个长期存在的宿主。弹窗继承主应用的插件与注入上下文。 |
| `useFunctionComponent({ component, props })` | 在客户端事件中打开组件，返回 `Promise<unknown>`。调用方校验结果并处理拒绝。 |
| `usePopupVisible()` | 在弹窗或其后代的 `setup` 中读取当前实例的 `Ref<boolean>`。 |
| `usePopupMethods()` | 在同一作用域取得 `confirm(value)` 和 `close(reason)`。前者兑现 Promise，后者拒绝。 |
| `usePopupAll()` | 一次取得 `visible`、`confirm`、`close`。 |
| `FnComponentProps<T>` | 包导出的 Props 工具类型。`0.2.4` 有声明问题，业务代码应独立声明共享契约。 |

## 调用示例

以下示例用于客户端 SPA。先在 `AppRoot.vue` 的脚本中导入 `FunctionGenView`，并在模板中渲染一次。页面调用方传入所属生命周期的 `AbortSignal`，取消或导航离开时返回 `false`。

```ts
import { useFunctionComponent } from "@stardev/fn-component-gen";

import ProjectDetailsPopup from "@/popup/project/ProjectDetailsPopup.vue";

export async function openProjectDetails(
  projectName: string,
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;

  const props = { projectName, signal };

  try {
    const result = await useFunctionComponent({ component: ProjectDetailsPopup, props });
    if (result !== true) throw new Error("项目详情弹窗返回了无效结果");
    return result;
  } catch (reason) {
    if (reason === "cancel" || reason === "back") return false;
    throw reason;
  }
}
```

`src/popup/project/ProjectDetailsPopup.vue` 用 Reka UI 的受控状态将 Escape、点击外部等关闭请求转换为 `close()`：

```vue
<script setup lang="ts">
import { usePopupAll } from "@stardev/fn-component-gen";
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from "reka-ui";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{ projectName: string; signal: AbortSignal }>();
const { visible, confirm, close } = usePopupAll();
const settled = ref(false);
const open = computed(() => visible.value && !settled.value);

function accept() {
  if (settled.value) return;
  if (props.signal.aborted) {
    cancel();
    return;
  }
  settled.value = true;
  confirm(true);
}

function cancel() {
  if (settled.value) return;
  settled.value = true;
  close("cancel");
}

function onOpenChange(open: boolean) {
  if (!open) cancel();
}

onMounted(() => {
  if (props.signal.aborted) cancel();
  else props.signal.addEventListener("abort", cancel, { once: true });
});

onBeforeUnmount(() => props.signal.removeEventListener("abort", cancel));
</script>

<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay class="fixed inset-0 bg-black/50" />
      <DialogContent class="fixed left-1/2 top-1/2 w-80 max-w-full -translate-1/2 rounded bg-white p-4">
        <DialogTitle>{{ props.projectName }}</DialogTitle>
        <DialogDescription>确认已查看项目详情。</DialogDescription>
        <button type="button" @click="cancel">取消</button>
        <button type="button" @click="accept">确认</button>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
```

复杂的 Props 和结果契约由调用处和弹窗共享类型。懒加载时先取模块，再传组件，例如 `const { default: Popup } = await import("@/popup/project/ProjectDetailsPopup.vue")`。关闭必须经过 `close` 或 `confirm`，只写 `visible.value = false` 会留下未结束的 Promise。关键操作使用合适的 Reka Alert Dialog 语义。

## 导航与结束

- 页面弹窗默认归属于发起它的路由。调用方为每次打开创建 `AbortController`，在成功导航离开该路由或页面卸载前执行 `abort()`。组件复用而业务对象已变更的路由也算离开。导航被拦截时保留弹窗。跨路由保留必须明确声明并绑定到应用层所有者。
- 项目可用 Vue Router 的成功导航回调或页面卸载检测结束时机。路由回调和信号监听都要释放。浏览器的 `popstate` 由库处理，普通程序导航仍由调用方结束。取消通过 `close(reason)` 让 Promise 拒绝，调用方把预期取消映射为可处理的结果。确认和取消须防重复调用，取消后禁止迟到的确认产生业务副作用。
- 验收覆盖确认、取消、Escape、重复触发、焦点恢复、并发以及导航。尤其验证宿主尚未渲染该弹窗就取消、普通路由切换、浏览器返回和导航被拦截。取消后应同时满足弹窗关闭与 Promise 结束。
- 迁移已有受控表单时，可在 `popup/base/` 放一个桥接组件，将打开状态和插槽交给单宿主。原组件继续管理表单和请求状态，桥接组件负责路由取消、焦点恢复及忙碌时的关闭策略。危险操作使用可见的 `AlertDialogCancel` 接收初始焦点。取消只关闭界面和结束弹窗 Promise，已发送的业务请求由其原有流程处理。

## 类型兼容验收

- 接入或升级时按 [前端配置基线](frontend-config.md#typescript) 运行 `vue-tsc --build`，用项目自有 Props 和结果类型核对实际调用。`0.2.4` 的声明问题已知，业务代码禁止使用其 `FnComponentProps` 作为类型事实来源。返回值从 `unknown` 收窄。
- 基线 `skipLibCheck: true` 不等于依赖声明已测试。需要校验第三方声明时，以目标锁定版本做独立检查，实测类型、导航、重复结束和宿主生命周期；仅目标为 `0.2.4` 时才引用该版本记录。不要放宽应用检查或隐去失败。

## 0.2.4 源码审查

已阅读入口、全部 `src`、类型声明、构建配置、构建脚本、包清单和上游 README。运行时用隔离 Node／Vue／jsdom 环境对本地源码打包产物与 npm 发布包分别复现。两者的宿主挂载、Props 传递、确认兑现和取消拒绝均通过。上面的调用和组件示例在独立环境通过了 `vue-tsc --build`，依赖声明的报错另行验证。独立 App 模式的发现仅作为上游审查证据。以下记录按影响排序。

| 影响 | 问题与证据 | 修复方向供决策 |
|---|---|---|
| 高，SSR | `src/hooks/functionComponent.ts:233` 在模块顶层读 `window`。无 DOM 的 Node 直接导入，源码及 npm 包均报 `ReferenceError`。 | 在客户端安装监听器，并明确按宿主或 App 的生命周期释放。 |
| 高，重复结束 | `src/hooks/functionComponent.ts:120`、`:166` 的结束路径每次都排清理定时器。独立 App 模式先 `confirm` 后 `close`，第二次 `removeChild` 实测抛 `NotFoundError`。浏览器后退也可能再次调用尚在清理期的实例。 | 在库内部把兑现和清理做成幂等的一次性状态转换，同时管理打开和关闭定时器。 |
| 高，宿主生命周期 | `src/RenderContainer.ts:7`、`:12` 与 `src/utils/popupComponent.ts:35` 使用全局模式及只增不减的订阅。卸载宿主后再次打开无界面且 Promise 挂起，重新挂载未立即渲染现有队列。双宿主实测同一弹窗显示两份。源码另可见模式切换会把独立 App 值混入 `h()` 的组件列表。 | 约束宿主唯一性，注册时同步快照，卸载时退订并结束待处理实例，分开管理两种模式。 |
| 中，类型契约 | `src/hooks/functionComponent.ts:20` 对组件使用 `ExtractPropTypes<T>`，`src/types/utils.d.ts:3` 的 `InstanceType<T>` 缺少有效约束。已验证发布包在跳过依赖声明检查时接受缺失或错误类型的必填 Prop，完整声明检查则报 `TS2344` 和 `TS2536`。`confirm`／`close` 参数为 `any`，结果为 `Promise<unknown>`。 | 从组件公开 Props 推导参数，在声明测试中覆盖必填参数和错误类型，再设计结果泛型。 |
| 中，导航与取消 | `src/hooks/functionComponent.ts:223` 只监听浏览器 `popstate`。已验证 `history.pushState` 后 Promise 仍挂起，派发 `popstate` 后以 `"back"` 拒绝。顶层监听器无清理入口。 | 明确定义浏览器后退、路由导航和应用卸载各自的关闭边界。 |
| 中，渲染警告 | `src/RenderContainer.ts:11` 将组件存入深层 `ref` 数组，宿主模式已复现 Vue 的组件被响应式代理警告。 | 用 `shallowRef` 或对组件定义采用 `markRaw`，并在渲染列表中使用稳定的实例标识。 |
| 低，文档与验证入口 | 上游 `README.md:56`、`:107` 的 `await import(...).default` 会先读 Promise 的 `.default`，实测得到 `undefined`。`package.json:8` 的测试为故意失败的占位命令。`scripts/build.js:6`、`:9` 还保留两次 Rollup 调用，而包的正式构建脚本已直接执行能生成 JS 和声明的配置。 | 修正懒加载示例、补实际回归测试，确认旧构建脚本是否仍有调用方。 |
