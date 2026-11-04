# VueUse 使用规范

适用于 Vue 前端的通用组合式逻辑。项目依赖和交付检查见 [前端技术规范](../preferences/frontend.md)。

## 选型顺序

1. Vue 原生响应式、生命周期和组件能力使用 `ref`、`computed`、`watch`、`onMounted`、`defineModel` 等 Vue API。
2. 实现浏览器能力、事件订阅、观察器、计时器和其他通用组合式逻辑前，先查 [VueUse 函数索引](https://vueuse.org/functions) 与项目 lockfile。当前 `@vueuse/core` 已提供且满足行为要求时，直接按名称导入复用，避免重复实现和无增益的封装。
3. 业务规则、领域状态和请求契约复用项目已有模块。需要组合多项能力、封装业务行为或处理 VueUse 未覆盖的需求时，再编写 `composables/useXxx.ts`，保持清晰的输入、输出与清理边界。
4. 引入前核对所锁版本的签名和选项、目标浏览器与 SSR 支持。下表是常用入口，完整清单和可选扩展以官方文档为准。 [VueUse 最佳实践](https://vueuse.org/guide/best-practice)

## 常用 API 速查

| 场景 | 可用 API | 选用提示 |
|---|---|---|
| 本地偏好 | `useStorage`、`useLocalStorage`、`useSessionStorage` | 保存主题、密度、折叠等界面偏好。已有对象的结构变化要考虑旧值，按需迁移或使用 `mergeDefaults` 补齐字段。 |
| 主题与视口 | `useColorMode`、`useDark`、`useMediaQuery`、`useBreakpoints`、`usePreferredReducedMotion` | 跟随系统主题、响应式断点或减少动效设置。纯样式变化可使用 CSS 媒体查询。 |
| 元素与滚动 | `useResizeObserver`、`useElementSize`、`useIntersectionObserver`、`useScroll`、`useInfiniteScroll` | 分别用于尺寸回调、响应式尺寸、相交监听、滚动状态与触底加载。业务分页和停止条件由调用方决定。 |
| 交互与事件 | `useEventListener`、`onClickOutside`、`onKeyStroke`、`useFocus`、`useClipboard` | 用于全局事件、浮层外部点击、键盘操作、焦点和复制。剪贴板能力可能受浏览器和权限限制，按需检查 `isSupported` 并处理失败。 |
| 防抖与定时 | `useDebounceFn`、`useThrottleFn`、`watchDebounced`、`useIntervalFn`、`useTimeoutFn` | 区分函数调用和响应式监听。核对前沿、尾沿、停止及重启语义，尤其是搜索请求和轮询。 |
| 异步与网络 | `useAsyncState`、`useFetch`、`useOnline`、`useWebSocket` | `useAsyncState` 可包装既有 API 函数的异步状态。`useFetch` 适用于符合项目请求约定的 Fetch 场景。`useOnline` 表示浏览器感知的联网状态。 |

## 业务与生命周期边界

- 后端业务数据仍经项目统一 API 层获取。需要加载或错误状态时可在组件或 composable 中用 `useAsyncState` 包装已有 API 函数。接入 `useFetch` 或 `useWebSocket` 时沿用项目的鉴权、错误处理和连接管理约定。
- 浏览器存储只用于适合保存在客户端的非敏感界面状态。账号令牌和会话策略遵循 [统一鉴权](unified-auth.md)，业务数据以服务端为准。
- 涉及浏览器对象或权限时，处理 SSR、客户端未挂载、功能不可用和拒绝授权。事件订阅、计时器和网络连接应绑定组件或显式 effect scope，检查离开页面时是否清理，并按所用 API 管理仍在进行的异步任务。

例如，表格密度是界面偏好，可以直接使用 VueUse 持久化，同时让 Vue 计算按钮文案：

```vue
<script setup lang="ts">
import { useLocalStorage } from "@vueuse/core";
import { computed } from "vue";

const compact = useLocalStorage("ranxin:project-list:compact", false);
const densityLabel = computed(() => (compact.value ? "切换为宽松" : "切换为紧凑"));
</script>

<template>
  <button type="button" @click="compact = !compact">{{ densityLabel }}</button>
</template>
```
