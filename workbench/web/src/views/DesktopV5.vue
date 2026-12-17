<script setup lang="ts">
import { ArrowRight, Image, ImageOff, LayoutGrid } from "@lucide/vue";
import { useNow, useStorage } from "@vueuse/core";
import { type ComputedRef, computed, inject, type Ref, ref } from "vue";
import DeskActivity from "@/components/desktop/DeskActivity.vue";
import portrait from "@/components/desktop/desktop-character.webp";
import { type DesktopTab, findWindowApp } from "@/components/desktop/desktopApps";
import QuickLaunch from "@/components/desktop/QuickLaunch.vue";
import { useWindowCommands } from "@/composables/useWindowCommands";
import type { DesktopPosition } from "@/lib/desktopPosition";
import type { ProjectMap } from "@/types/map";

const requestWindow = useWindowCommands();
const { position = "center" } = defineProps<{ position?: DesktopPosition }>();
const lastTab = inject<ComputedRef<DesktopTab | undefined>>("v5LastTab");
const project = inject<Ref<string>>("v5Project", ref(""));
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());
const art = useStorage("ranxin:v5:desktop:illustration", true);
const failed = ref(false);
const now = useNow({ interval: 30000 });
const greeting = computed(() => {
  const hour = now.value.getHours();
  return hour < 5
    ? "夜深了"
    : hour < 12
      ? "上午好"
      : hour < 14
        ? "中午好"
        : hour < 18
          ? "下午好"
          : "晚上好";
});
const date = computed(() =>
  now.value.toLocaleDateString("zh-CN", { month: "long", day: "numeric", weekday: "long" }),
);
const current = computed(() =>
  map.value?.nodes.find((n) => n.dir === project.value && n.state !== "archived"),
);
const resume = computed(() => {
  const tab = lastTab?.value;
  if (tab && findWindowApp(tab.path)) return { label: "继续 · " + tab.label, to: tab.path };
  const node = current.value;
  if (node)
    return {
      label: "继续 · " + node.name,
      to: { path: "/registry", query: { project: node.dir } },
    };
  return { label: "进入工作空间", to: "/overview" };
});
</script>
<template>
  <div
    class="desk @container relative isolate flex h-full min-h-0 w-full flex-col overflow-hidden bg-paper text-ink"
    :class="{ 'with-art': art && !failed }"
  >
    <div
      v-if="art && !failed"
      class="scene pointer-events-none absolute inset-0 -z-10 select-none"
      aria-hidden="true"
    >
      <svg
        aria-hidden="true"
        class="absolute inset-0 h-full w-full"
        viewBox="0 0 1600 900"
        fill="none"
        preserveAspectRatio="none"
      >
        <path
          d="M-80 780C490 914 1264 716 1680 60V1000H-80Z"
          fill="currentColor"
          class="text-[#b2add7]/25 dark:text-[#383766]/35"
        />
        <path
          d="M-80 836Q980 1040 1660 238"
          stroke="currentColor"
          class="text-white/80 dark:text-white/15"
        />
        <path
          d="M-20 190Q200 48 652 -10H-20Z"
          fill="currentColor"
          class="text-[#c5b4cb]/15 dark:text-white/4"
        />
      </svg>
      <div class="portrait absolute inset-y-0 right-0 hidden w-[51%] @min-[940px]:block">
        <div
          class="absolute top-[42%] left-[60%] aspect-square w-4/5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80 dark:border-white/20"
        >
          <div
            class="absolute inset-[4%] rounded-full border border-white/50 bg-white/20 dark:border-white/10 dark:bg-white/4"
          />
          <span class="absolute top-[16%] left-[10%] text-[2cqw] text-[#b19267] dark:text-[#f5d8a7]"
            >✦</span
          >
          <span class="absolute top-[26%] left-[4%] text-[1cqw] text-[#9980b5] dark:text-[#d5b5fa]"
            >✦</span
          >
        </div>
        <img
          :src="portrait"
          alt=""
          draggable="false"
          fetchpriority="high"
          class="absolute right-0 bottom-0 h-[96%] w-full object-contain object-right-bottom drop-shadow-[0_14px_35px_rgba(80,68,122,.12)] dark:brightness-85"
          @error="failed = true"
        >
      </div>
    </div>

    <div
      data-desktop-operation-viewport
      class="desk-scroll mb-[76px] flex min-h-0 flex-1 flex-col overflow-y-auto max-[819px]:mb-16"
    >
      <main
        :data-operation-position="position"
        class="desk-body @container flex shrink-0 flex-col gap-[clamp(0.75rem,calc(8vh-2.85rem),3rem)]"
      >
        <header class="relative">
          <div class="flex items-center gap-3 text-[13px] font-medium tracking-wide text-ink-soft">
            <span class="h-px w-8 bg-current" />
            <time>{{ date }}</time>
            <div class="ml-auto flex min-w-0 shrink-0 items-center gap-1">
              <slot name="controls" />
              <button
                type="button"
                :title="art ? '关闭桌面插画' : '开启桌面插画'"
                :aria-label="art ? '关闭桌面插画' : '开启桌面插画'"
                :aria-pressed="art"
                class="grid size-9 place-items-center rounded-xl hover:bg-surface/65"
                @click="
                  art = !art;
                  failed = false;
                "
              >
                <component :is="art ? ImageOff : Image" :size="16" />
              </button>
            </div>
          </div>
          <h1
            class="mt-2 mb-[clamp(1rem,calc(7vh-2.15rem),1.75rem)] text-[clamp(2rem,7.8cqw,4.6rem)] font-semibold leading-tight tracking-[-.045em]"
          >
            {{ greeting }}，燃芯<span class="text-[#8373bb] dark:text-[#b3a6ea]">。</span>
          </h1>
          <div class="flex flex-wrap items-center gap-3">
            <button
              type="button"
              @click="requestWindow({ type: 'open', target: resume.to })"
              class="group inline-flex min-h-12 max-w-full items-center gap-5 rounded-xl bg-[#2c355c] px-5 py-3 font-medium text-white shadow-lg shadow-[#3a3867]/15 hover:bg-[#404a79] dark:bg-[#d7dbfb] dark:text-[#1b2544] dark:hover:bg-white"
            >
              <span class="truncate">{{ resume.label }}</span>
              <ArrowRight
                :size="18"
                class="shrink-0 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
              />
            </button>
            <button
              type="button"
              v-if="resume.to !== '/overview'"
              @click="requestWindow({ type: 'open', target: '/overview' })"
              class="flex min-h-11 items-center gap-2 rounded-xl px-3 text-ink-soft hover:bg-surface/65"
            >
              <LayoutGrid :size="16" />项目总览
            </button>
            <button
              type="button"
              v-else
              @click="requestWindow({ type: 'open', target: '/registry' })"
              class="flex min-h-11 items-center gap-2 rounded-xl px-3 text-ink-soft hover:bg-surface/65"
            >
              管理项目 <ArrowRight :size="15" />
            </button>
          </div>
        </header>
        <QuickLaunch />
        <DeskActivity />
      </main>
    </div>
  </div>
</template>
<style scoped>
.scene {
  background:
    radial-gradient(ellipse at 74% 35%, #fffaf7 0%, transparent 46%),
    linear-gradient(127deg, #edf2ff 0%, #f5efef 56%, #e2deee 100%);
}
html.dark .scene {
  background:
    radial-gradient(ellipse at 78% 40%, #393453 0%, transparent 48%),
    linear-gradient(125deg, #141b32, #1b2036 46%, #24223a);
}
.desk-scroll {
  padding-block: clamp(16px, 3vh, 38px);
}
.desk-body[data-operation-position="top"] {
  margin-block-end: auto;
}
.desk-body[data-operation-position="center"] {
  margin-block: auto;
}
.desk-body[data-operation-position="bottom"] {
  margin-block-start: auto;
}
.desk-body {
  width: min(90%, 880px);
  margin-inline: auto;
}
@container (min-width: 940px) {
  .with-art .desk-body {
    width: clamp(486px, 43cqw, 960px);
    margin-inline-start: clamp(40px, calc(13cqw - 96px), 19cqw);
  }
}
</style>
