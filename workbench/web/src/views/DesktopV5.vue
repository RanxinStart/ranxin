<script setup lang="ts">
import { ArrowRight, ArrowUpRight, Globe2, Image, ImageOff, LayoutGrid } from "@lucide/vue";
import { useNow } from "@vueuse/core";
import {
  type ComputedRef,
  computed,
  defineAsyncComponent,
  inject,
  type Ref,
  ref,
  watch,
} from "vue";
import BackgroundRing from "@/components/desktop/BackgroundRing.vue";
import DeskActivity from "@/components/desktop/DeskActivity.vue";
import portrait from "@/components/desktop/desktop-character.webp";
import { type DesktopTab, findWindowApp } from "@/components/desktop/desktopApps";
import NightSky from "@/components/desktop/NightSky.vue";
import PortraitOrbit from "@/components/desktop/PortraitOrbit.vue";
import QuickLaunch from "@/components/desktop/QuickLaunch.vue";
import { embeddedBridge } from "@/composables/useEmbeddedBrowser";
import { useWindowCommands } from "@/composables/useWindowCommands";
import type { DesktopPosition } from "@/lib/desktopPosition";
import { usePreference } from "@/lib/desktopPreferences";
import { projectSites } from "@/lib/projectSites";
import type { ProjectMap } from "@/types/map";

const CopyInstruction = defineAsyncComponent(
  () => import("@/components/project/CopyInstruction.vue"),
);
const requestWindow = useWindowCommands();
const { position = "center" } = defineProps<{ position?: DesktopPosition }>();
const lastTab = inject<ComputedRef<DesktopTab | undefined>>("v5LastTab");
const project = inject<Ref<string>>("v5Project", ref(""));
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());
const art = usePreference("ranxin:v5:desktop:illustration", true);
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
const startInstruction = computed(() => {
  const node = current.value;
  if (!node) return "";
  return [
    `本次工作项目：${node.name}`,
    `工作目录：Ranxin 仓库下的 ${node.dir === "." ? "仓库根目录（.）" : node.dir}`,
    "开工前先确认当前会话能访问所选项目目录和规则；找不到就说明情况，不要改别的仓库。",
    "先读取仓库根目录 AGENTS.md，再按层读取项目适用的 AGENTS.override.md 或 AGENTS.md，并按仓库规则登记任务。",
    "只在这个项目范围内处理我接下来给出的需求；如需修改其他项目，先说明原因。",
  ].join("\n");
});
const sites = computed(() => projectSites(current.value));
const browserError = ref("");
watch(project, () => {
  browserError.value = "";
});
async function openSite(event: MouseEvent, url: string) {
  if (!embeddedBridge) return;
  event.preventDefault();
  browserError.value = "";
  try {
    await embeddedBridge.core.invoke("browser_action", {
      action: "open_deployed_site",
      address: url,
    });
  } catch (error) {
    const latest = sites.value.some((site) => site.url === url);
    if (!latest) return;
    browserError.value = String(error).includes("Windows 未能")
      ? "Windows 没能打开默认浏览器。"
      : "请先更新并重开工作台，再从默认浏览器打开。";
  }
}
const primaryAction =
  "group inline-flex min-h-12 max-w-full items-center gap-5 rounded-xl bg-[#2c355c] px-5 py-3 font-medium text-white shadow-lg shadow-[#3a3867]/15 hover:bg-[#404a79] dark:bg-[#d7dbfb] dark:text-[#1b2544] dark:hover:bg-white";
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
      <NightSky />
      <BackgroundRing />
      <div class="portrait" data-desktop-portrait>
        <PortraitOrbit
          class="portrait-orbit absolute top-[28%] left-[57%] aspect-square -translate-x-1/2 -translate-y-1/2"
        />
        <img
          :src="portrait"
          alt=""
          draggable="false"
          fetchpriority="high"
          class="absolute right-0 bottom-0 h-full w-full object-contain object-bottom drop-shadow-[0_14px_35px_rgba(80,68,122,.12)] dark:brightness-85"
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
            <CopyInstruction
              v-if="startInstruction"
              label="在此项目开始工作"
              :instruction="startInstruction"
              :include-desktop-endpoint="false"
              :button-class="primaryAction"
            />
            <button
              type="button"
              @click="requestWindow({ type: 'open', target: resume.to })"
              :class="
                startInstruction
                  ? 'flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-xl px-3 text-ink-soft hover:bg-surface/65'
                  : primaryAction
              "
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
          <div v-if="sites.length" class="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <span class="mr-1 inline-flex items-center gap-1 text-xs text-ink-soft"
              ><Globe2 :size="13" />部署地址</span
            >
            <a
              v-for="site in sites"
              :key="site.url"
              :href="site.url"
              target="_blank"
              rel="noopener noreferrer"
              :title="'用默认浏览器打开 ' + site.host"
              class="inline-flex min-h-7 max-w-full items-center gap-1 rounded-md border border-line/80 bg-surface/45 px-2 text-xs text-ink hover:bg-surface"
              @click="openSite($event, site.url)"
            >
              <span class="truncate">{{ site.host }}</span>
              <ArrowUpRight :size="12" class="shrink-0 text-accent" />
            </a>
          </div>
          <p
            v-if="browserError && sites.length"
            :key="current?.dir"
            role="alert"
            class="mt-1 text-xs text-ochre"
          >
            {{ browserError }}
          </p>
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
/* 大屏只放大构图，不把操作区和人物分别推到屏幕两端。 */
.portrait {
  display: none;
}
@media (min-aspect-ratio: 5 / 4) and (min-height: 600px) {
  @container (min-width: 940px) {
    .with-art .desk-scroll,
    .portrait {
      /* 原图人物几乎占满画布高度，按可见人物约 2/3 屏高反推宽度。 */
      --portrait-target: calc(100vh * 2 / 3 * 1444 / 1089);
      --desk-gap: clamp(16px, 2cqw, 40px);
      --desk-composition: max(2180px, calc(980px + var(--desk-gap) + var(--portrait-target)));
      --desk-side: max(clamp(26px, 6cqw, 126px), calc((100% - var(--desk-composition)) / 2));
      --desk-span: calc(100% - 2 * var(--desk-side));
      --desk-control-floor: min(640px, calc(var(--desk-span) * 0.44));
      --portrait-width: min(
        var(--portrait-target),
        calc(var(--desk-span) - var(--desk-control-floor) - var(--desk-gap))
      );
    }
    .with-art .desk-body {
      inline-size: min(
        980px,
        calc(var(--desk-span) * 0.52),
        calc(var(--desk-span) - var(--portrait-width) - var(--desk-gap))
      );
      margin-inline-start: var(--desk-side);
    }
    .portrait {
      display: block;
      position: absolute;
      inset-block-end: 0;
      inset-inline-end: var(--desk-side);
      /* 装饰与实际人物共用插画比例，不按整块屏幕高度定位。 */
      inline-size: var(--portrait-width);
      aspect-ratio: 1444 / 1089;
    }
    .portrait-orbit {
      inline-size: min(79%, 73vh);
    }
  }
}
@media (max-height: 650px) {
  .desk-scroll {
    padding-block: 14px;
  }
}
</style>
