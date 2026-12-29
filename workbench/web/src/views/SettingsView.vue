<script setup lang="ts">
import {
  ChevronRight,
  Cpu,
  HardDrive,
  MessageSquareText,
  Monitor,
  PanelsTopLeft,
  RefreshCw,
} from "@lucide/vue";
import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SettingsAppearance from "@/components/desktop/SettingsAppearance.vue";
import SettingsApps from "@/components/desktop/SettingsApps.vue";
import SettingsCache from "@/components/desktop/SettingsCache.vue";
import SettingsLocalModels from "@/components/desktop/SettingsLocalModels.vue";
import SettingsPrompts from "@/components/desktop/SettingsPrompts.vue";
import SettingsRuntime from "@/components/desktop/SettingsRuntime.vue";

const sections = [
  { id: "appearance", label: "外观与桌面", icon: Monitor, color: "bg-sky-600" },
  { id: "apps", label: "应用显示", icon: PanelsTopLeft, color: "bg-violet-600" },
  { id: "runtime", label: "运行与更新", icon: RefreshCw, color: "bg-teal-600" },
  { id: "cache", label: "缓存管理", icon: HardDrive, color: "bg-amber-600" },
  { id: "local-models", label: "本地模型", icon: Cpu, color: "bg-cyan-700" },
  { id: "prompts", label: "提示词管理", icon: MessageSquareText, color: "bg-indigo-600" },
] as const;
type Section = (typeof sections)[number]["id"];
const section = ref<Section>("appearance");
const visited = ref<Section[]>(["appearance"]);
const route = useRoute();
const router = useRouter();
function select(id: Section) {
  void router.replace({ path: "/settings", query: id === "appearance" ? {} : { section: id } });
}
watch(
  () => route.query.section,
  (value) => {
    const id = sections.find((item) => item.id === value)?.id ?? "appearance";
    section.value = id;
    if (!visited.value.includes(id)) visited.value.push(id);
  },
  { immediate: true },
);
</script>
<template>
  <AppWorkspace label="工作台设置" :scroll="false">
    <div class="flex h-full min-h-0 flex-col @min-[620px]/app:flex-row">
      <nav
        aria-label="设置分类"
        data-settings-navigation
        class="flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-paper px-2 py-2 @min-[620px]/app:w-43 @min-[620px]/app:flex-col @min-[620px]/app:border-r @min-[620px]/app:border-b-0 @min-[620px]/app:p-2.5"
      >
        <p class="hidden px-2 pt-2 pb-3 text-xs font-semibold text-ink-soft @min-[620px]/app:block">
          工作台偏好
        </p>
        <button
          v-for="item in sections"
          :key="item.id"
          type="button"
          :aria-current="section === item.id ? 'page' : undefined"
          class="group flex min-w-16 flex-1 flex-col items-center gap-1 rounded-lg px-1 py-1.5 text-center text-[11px] transition-colors hover:bg-surface @min-[620px]/app:min-h-10 @min-[620px]/app:flex-none @min-[620px]/app:flex-row @min-[620px]/app:gap-2 @min-[620px]/app:px-2 @min-[620px]/app:text-left @min-[620px]/app:text-[13px]"
          :class="section === item.id ? 'bg-accent-soft font-semibold text-accent' : 'text-ink'"
          @click="select(item.id)"
        >
          <span
            class="grid size-6 shrink-0 place-items-center rounded-md text-white shadow-xs"
            :class="item.color"
            ><component :is="item.icon" :size="15" aria-hidden="true" /></span
          >
          <span class="whitespace-nowrap @min-[620px]/app:flex-1">{{ item.label }}</span>
          <ChevronRight
            v-if="section === item.id"
            :size="13"
            class="hidden shrink-0 @min-[620px]/app:block"
            aria-hidden="true"
          />
        </button>
      </nav>
      <main class="min-h-0 min-w-0 flex-1 overflow-hidden bg-paper/45">
        <div
          v-show="section !== 'prompts'"
          class="h-full overflow-y-auto overscroll-contain px-4 py-5 @min-[620px]/app:px-6 @min-[620px]/app:py-6"
        >
          <div class="mx-auto max-w-3xl">
            <SettingsAppearance v-show="section === 'appearance'" />
            <SettingsApps v-if="visited.includes('apps')" v-show="section === 'apps'" />
            <SettingsRuntime v-if="visited.includes('runtime')" v-show="section === 'runtime'" />
            <SettingsCache v-if="section === 'cache'" />
            <SettingsLocalModels v-if="section === 'local-models'" />
          </div>
        </div>
        <SettingsPrompts v-if="visited.includes('prompts')" v-show="section === 'prompts'" />
      </main>
    </div>
  </AppWorkspace>
</template>
