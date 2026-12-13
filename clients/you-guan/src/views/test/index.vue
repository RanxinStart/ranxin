<script setup lang="ts">
import { useRoute, useRouter } from "vue-router";
import PopupTest from "./components/PopupTest.vue";
import ComponentPreview from "./components/ComponentPreview.vue";
import CheckTagDemo from "./components/CheckTagDemo.vue";
import ApiDebugger from "./components/ApiDebugger.vue";
import StylePreview from "./components/StylePreview.vue";

const route = useRoute();
const router = useRouter();

const tabs = [
  { key: "popup", label: "弹窗测试", component: PopupTest },
  { key: "component", label: "组件预览", component: ComponentPreview },
  { key: "checktag", label: "标签选择", component: CheckTagDemo },
  { key: "api", label: "API 调试", component: ApiDebugger },
  { key: "style", label: "样式预览", component: StylePreview },
] as const;

type TabKey = (typeof tabs)[number]["key"];

const currentTab = computed<TabKey>(() => {
  const q = route.query.tab as string;
  return (tabs.find((t) => t.key === q)?.key ?? "popup") as TabKey;
});

function switchTab(key: TabKey) {
  router.replace({ query: { ...route.query, tab: key } });
}

const activeComponent = computed(() => tabs.find((t) => t.key === currentTab.value)?.component);

// 复用样式
const tailwindStyle = {
  header: 'flex items-center justify-between gap-3 mb-5 pb-3 border-b border-[var(--color-border-purple-2)]',
  title: 'flex items-center gap-2 text-base font-semibold text-[var(--color-primary-light)]',
  badge: 'text-[10px] px-1.5 py-0.5 rounded-sm bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)] border border-[var(--color-border-pink)]',
  tabBtn: 'px-4 py-2 text-sm rounded-md border transition-all cursor-pointer',
  tabBtnActive: 'bg-gradient-to-r from-[var(--color-primary-deep)] to-[var(--color-secondary-deep)] text-white border-transparent shadow-[0_0_12px_var(--color-shadow-pink)]',
  tabBtnIdle: 'bg-[var(--color-bg-panel)] text-[var(--text-color-1)] border-[var(--color-border-purple-3)] hover:border-[var(--color-border-pink)] hover:text-[var(--color-primary-light)]',
} as const;
</script>

<template>
  <section class="h-full overflow-y-auto p-[24px_32px]">
    <!-- 顶部标题 -->
    <div :class="tailwindStyle.header">
      <div :class="tailwindStyle.title">
        <span class="text-[var(--color-primary)]">🧪</span>
        <span>开发沙盒</span>
        <span :class="tailwindStyle.badge">DEV ONLY</span>
      </div>
      <span class="text-xs text-[var(--color-text-3)] font-mono">/test</span>
    </div>

    <!-- Tab 导航 -->
    <div class="flex flex-wrap gap-2 mb-6">
      <button
        v-for="t in tabs"
        :key="t.key"
        :class="[tailwindStyle.tabBtn, currentTab === t.key ? tailwindStyle.tabBtnActive : tailwindStyle.tabBtnIdle]"
        @click="switchTab(t.key)"
      >
        {{ t.label }}
      </button>
    </div>

    <!-- 当前 Tab 内容 -->
    <div class="max-w-[1100px]">
      <component :is="activeComponent" v-if="activeComponent" />
    </div>
  </section>
</template>
