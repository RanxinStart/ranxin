<script setup lang="ts">
import {
  ArrowUpRight,
  FolderKanban,
  Globe2,
  Image,
  ImageOff,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
} from "@lucide/vue";
import { useIntervalFn, useNow } from "@vueuse/core";
import { computed, defineAsyncComponent, inject, type Ref, ref, watch } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import BackgroundRing from "@/components/desktop/BackgroundRing.vue";
import BreathingPortrait from "@/components/desktop/BreathingPortrait.vue";
import DeskActivity from "@/components/desktop/DeskActivity.vue";
import { portraits, useDesktopPortrait } from "@/components/desktop/desktopPortraits";
import NightSky from "@/components/desktop/NightSky.vue";
import PortraitOrbit from "@/components/desktop/PortraitOrbit.vue";
import QuickLaunch from "@/components/desktop/QuickLaunch.vue";
import { embeddedBridge } from "@/composables/useEmbeddedBrowser";
import { useWindowCommands } from "@/composables/useWindowCommands";
import type { DesktopPosition } from "@/lib/desktopPosition";
import { usePreference } from "@/lib/desktopPreferences";
import { projectSites } from "@/lib/projectSites";
import { renderPrompt } from "@/lib/promptTemplates";
import { useWorkspaceRefresh } from "@/lib/refreshWorkspace";
import type { ProjectMap } from "@/types/map";

const CopyInstruction = defineAsyncComponent(
  () => import("@/components/project/CopyInstruction.vue"),
);
const { position = "center", canChooseProject = false } = defineProps<{
  position?: DesktopPosition;
  canChooseProject?: boolean;
}>();
const emit = defineEmits<{ chooseProject: [] }>();
const requestWindow = useWindowCommands();
const quickLaunch = ref<InstanceType<typeof QuickLaunch>>();
const desktopMenuOpen = ref(false);
function openDesktopMenuFromKeyboard(event: MouseEvent) {
  if (event.detail === 0) desktopMenuOpen.value = true;
}
const project = inject<Ref<string>>("v5Project", ref(""));
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());
const art = usePreference("ranxin:v5:desktop:illustration", true);
const portrait = useDesktopPortrait();
const failed = ref(false);
watch([art, portrait], () => {
  failed.value = false;
});
function toggleIllustration() {
  art.value = !art.value;
}
const { refresh, refreshing } = useWorkspaceRefresh();
const desktopMenu = computed(() => [
  {
    id: "settings",
    label: "工作台设置",
    icon: SlidersHorizontal,
    select: () => requestWindow({ type: "open", target: { name: "settings" } }),
  },
  {
    id: "customize",
    label: "自定义常用应用",
    icon: Settings2,
    select: () => quickLaunch.value?.beginCustomization(),
  },
  ...(canChooseProject
    ? [
        {
          id: "choose-project",
          label: "选择工作项目",
          icon: FolderKanban,
          select: () => emit("chooseProject"),
        },
      ]
    : []),
  {
    id: "illustration",
    label: art.value ? "关闭桌面插画" : "开启桌面插画",
    icon: art.value ? ImageOff : Image,
    select: toggleIllustration,
  },
  {
    id: "refresh",
    label: "刷新界面…",
    icon: RefreshCw,
    separatorBefore: true,
    disabled: refreshing.value,
    select: () => void refresh(),
  },
]);
const now = useNow({ scheduler: (update) => useIntervalFn(update, 30000) });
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
const startInstruction = computed(() =>
  current.value ? renderPrompt("start-project", { 项目名称: current.value.name }) : "",
);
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
</script>
<template>
  <div
    class="desk @container relative isolate flex h-full min-h-0 w-full flex-col select-none overflow-hidden bg-paper text-ink"
    :class="{ 'with-art': art && !failed }"
    :style="{ '--portrait-ratio': portraits[portrait].ratio }"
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
          class="portrait-orbit absolute top-[28%] aspect-square -translate-x-1/2 -translate-y-1/2"
          :style="{ left: portraits[portrait].orbit }"
        />
        <BreathingPortrait :key="portrait" :portrait="portrait" @error="failed = true" />
      </div>
    </div>

    <div
      data-desktop-operation-viewport
      class="desk-scroll relative mb-[76px] flex min-h-0 flex-1 flex-col overflow-y-auto max-[819px]:mb-16"
    >
      <AppContextMenu v-model:open="desktopMenuOpen" :items="desktopMenu" label="桌面背景操作">
        <button
          type="button"
          data-desktop-background-menu
          aria-label="桌面背景操作（右键或菜单键）"
          class="absolute inset-0 z-0 cursor-default focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40"
          @click="openDesktopMenuFromKeyboard"
        />
      </AppContextMenu>
      <main
        :data-operation-position="position"
        class="desk-body @container relative z-10 flex shrink-0 flex-col gap-[clamp(0.75rem,calc(8vh-2.85rem),3rem)]"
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
                @click="toggleIllustration"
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
          <div
            v-if="startInstruction || canChooseProject"
            class="flex flex-wrap items-center gap-3"
          >
            <CopyInstruction
              v-if="startInstruction"
              label="在此项目开始工作"
              :instruction="startInstruction"
              :include-desktop-endpoint="false"
              :button-class="primaryAction"
            />
            <button
              v-else
              type="button"
              :class="primaryAction"
              title="先选择项目，再复制该项目的开工说明"
              @click="emit('chooseProject')"
            >
              <FolderKanban :size="16" class="shrink-0" aria-hidden="true" />
              <span>选择工作项目</span>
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
        <QuickLaunch ref="quickLaunch" />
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
      --portrait-target: calc(100vh * 2 / 3 * var(--portrait-ratio));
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
      aspect-ratio: var(--portrait-ratio);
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
