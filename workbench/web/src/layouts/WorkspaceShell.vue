<script setup lang="ts">
import { Columns2, Keyboard, Layers, Moon, Search, Sun } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { onKeyStroke, useDark, useDocumentVisibility, useIntervalFn, useNow } from "@vueuse/core";
import { computed, ref } from "vue";
import DesktopControls from "@/components/desktop/DesktopControls.vue";
import DesktopDock from "@/components/desktop/DesktopDock.vue";
import WorkspaceProjectPicker from "@/components/desktop/WorkspaceProjectPicker.vue";
import { useDesktopDock } from "@/composables/useDesktopDock";
import { hasOverlay, useNativeDesktop } from "@/composables/useNativeDesktop";
import { useWorkspace } from "@/composables/useWorkspace";
import { pauseDesktopScene } from "@/lib/desktopMotion";
import { type DesktopPosition, normalizeDesktopPosition } from "@/lib/desktopPosition";
import { usePreference } from "@/lib/desktopPreferences";
import { WORKSPACE_STATUS_HEIGHT } from "@/lib/windowLayout";
import DesktopV5 from "@/views/DesktopV5.vue";
import ApplicationWindow from "./ApplicationWindow.vue";
import AppSwitcher from "./AppSwitcher.vue";
import WorkspaceSearch from "./WorkspaceSearch.vue";

const {
  frames,
  tabs,
  requestWindow,
  windowApp,
  closing,
  finishClose,
  changeWindow,
  active,
  phone,
  focus,
  screen,
  nodes,
  map,
  error,
  recent,
  link,
  projectTitle,
  dismissStudio,
  activeProject,
  desktopProject,
  pickDesktop,
  pick,
  update,
  canScope,
} = useWorkspace();
const { items: dockItems, togglePin } = useDesktopDock(tabs);
const colorMode = usePreference<"light" | "dark" | "auto">("ranxin:theme", "auto");
const dark = useDark({ storageRef: colorMode });
const visibility = useDocumentVisibility();
const animationsPaused = computed(() =>
  pauseDesktopScene(visibility.value, focus.value, phone.value, frames.value),
);
const desktopPosition = usePreference<DesktopPosition>("ranxin:v5:desktop:position:1", "center", {
  serializer: { read: normalizeDesktopPosition, write: (value) => value },
});
const now = useNow({ scheduler: (update) => useIntervalFn(update, 15000) });
const clock = new Intl.DateTimeFormat("zh-CN", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const statusTime = computed(() => clock.format(now.value));
const currentApp = computed(() => (active.value ? windowApp(active.value.path)?.label : "桌面"));
function focusApp() {
  const target = active.value?.id ?? recent.value[0];
  if (!target) return;
  requestWindow({ type: "activate", id: target });
  focus.value = true;
}
const palette = ref<InstanceType<typeof WorkspaceSearch>>();
const projectPicker = ref<InstanceType<typeof WorkspaceProjectPicker>>();
const options = computed(() => {
  type Option = {
    label: string;
    value: string;
    group: string;
    description?: string;
    keywords?: string;
  };
  const groups = new Map<string, Option[]>();
  for (const node of nodes.value) {
    const group = node.category || "其他项目";
    const entry = {
      label: node.name,
      value: node.dir,
      group,
      description: node.dir === "." ? "Ranxin 仓库根目录" : node.dir,
      keywords: node.metadata?.domain,
    };
    const items = groups.get(group);
    if (items) items.push(entry);
    else groups.set(group, [entry]);
  }
  const items: Option[] = [
    { label: "全部项目", value: "", group: "工作范围" },
    ...Array.from(groups.values()).flat(),
  ];
  if (activeProject.value && !items.some((item) => item.value === activeProject.value)) {
    items.push({ label: activeProject.value, value: activeProject.value, group: "当前范围" });
  }
  return items;
});
const {
  native,
  drag,
  maximized,
  selected,
  ids,
  candidates,
  selectSwitch,
  commitSwitch,
  cancel,
  warning,
  switchReady,
  diagnosticsOpen,
  setDiagnosticsOpen,
  checks,
  lastChord,
  nativeState,
  probeStatus,
} = useNativeDesktop(dockItems, () => recent.value, requestWindow);
onKeyStroke(["k", "K"], (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.isComposing && !hasOverlay() && !selected.value) {
    e.preventDefault();
    palette.value?.show();
  }
});
onKeyStroke("Escape", (e) => {
  if (e.defaultPrevented) return;
  if (selected.value) {
    e.preventDefault();
    cancel();
  } else if (diagnosticsOpen.value && !hasOverlay()) setDiagnosticsOpen(false);
  else if (!hasOverlay() && focus.value) focus.value = false;
});
</script>
<template>
  <div
    class="rx-workspace relative flex h-dvh flex-col overflow-hidden bg-paper text-ink"
    :data-animations-paused="animationsPaused"
  >
    <header
      v-if="!focus"
      data-workspace-status
      :style="{ height: WORKSPACE_STATUS_HEIGHT + 'px' }"
      class="relative z-50 flex shrink-0 select-none items-center gap-1 border-b border-line/80 bg-surface/90 px-2 text-[12px] backdrop-blur-xl md:gap-2 md:px-3"
    >
      <button
        type="button"
        aria-label="Ranxin 桌面"
        class="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 font-semibold tracking-tight hover:bg-accent-soft"
        @click="requestWindow({ type: 'toggleDesktop' })"
      >
        <span
          class="grid size-[19px] place-items-center rounded-md bg-accent-soft text-accent ring-1 ring-inset ring-accent/20"
          ><Layers :size="12" /></span
        >
        <span>Ranxin</span>
      </button>
      <span aria-hidden="true" class="mx-0.5 h-3 w-px shrink-0 bg-line" />
      <span
        class="hidden max-w-28 shrink-0 truncate font-medium text-ink-soft lg:inline"
        :title="currentApp"
        >{{
          currentApp
        }}</span
      >
      <WorkspaceProjectPicker
        ref="projectPicker"
        v-if="canScope"
        :model-value="activeProject"
        :desktop-value="desktopProject"
        :options="options"
        @update:model-value="pick"
        @choose-desktop="pickDesktop"
      />
      <span v-if="error" class="truncate text-xs text-ochre" :title="error">项目信息不可用</span>
      <span
        v-else-if="map?.branch"
        class="hidden max-w-28 truncate rounded-md bg-paper px-1.5 py-0.5 font-mono text-[10px] text-ink-soft xl:block"
        >{{
          map.branch
        }}</span
      >
      <div class="relative flex h-full min-w-1 flex-1 select-none items-center justify-end">
        <button
          v-if="native"
          type="button"
          tabindex="-1"
          aria-label="拖动工作台"
          class="absolute inset-0 enabled:cursor-move"
          @mousedown.left.prevent="drag"
        />
        <span
          v-if="warning"
          class="pointer-events-none hidden truncate text-ochre lg:inline"
          role="status"
          >{{
            warning
          }}</span
        >
      </div>
      <div class="ml-auto flex shrink-0 items-center gap-0.5">
        <div v-if="native" class="relative">
          <button
            type="button"
            class="rx-status-control"
            title="快捷键检查"
            aria-label="快捷键检查"
            :aria-expanded="diagnosticsOpen"
            @click="setDiagnosticsOpen(!diagnosticsOpen)"
          >
            <Keyboard :size="14" />
          </button>
          <aside
            v-if="diagnosticsOpen"
            aria-label="快捷键检查状态"
            class="absolute top-8 right-0 z-[1300] grid w-58 gap-2 rounded-xl border border-line bg-surface p-3 text-xs text-ink shadow-xl"
          >
            <p>点击工作台，再测试 Alt+Tab。候选与任务栏一致，只有一个窗口也可打开选择器。</p>
            <p>可切换目标：{{ ids.length }} · 原生钩子：{{ nativeState }}</p>
            <p v-if="probeStatus.stage">按键检测：{{ probeStatus.stage }}</p>
            <p v-if="probeStatus.registration">钩子复查：{{ probeStatus.registration }}</p>
            <p>
              页面焦点：{{ checks.focus ? "有" : "无" }} · 弹层：{{ checks.modal ? "有" : "无" }} ·
              编辑：{{ checks.editing ? "是" : "否" }}
            </p>
            <p aria-live="polite">{{ lastChord || "尚未收到 Alt+Tab" }}</p>
          </aside>
        </div>
        <button
          type="button"
          title="全局搜索 Ctrl+K"
          aria-label="全局搜索"
          class="rx-status-control"
          @click="palette?.show()"
        >
          <Search :size="14" />
        </button>
        <button
          v-if="!phone"
          type="button"
          class="rx-status-control disabled:opacity-40"
          title="最近两个窗口左右平铺"
          :disabled="frames.filter((t) => !t.minimized).length < 2"
          @click="requestWindow({ type: 'tile' })"
        >
          <Columns2 :size="14" />
        </button>
        <button
          type="button"
          title="切换主题"
          aria-label="切换主题"
          class="rx-status-control"
          @click="dark = !dark"
        >
          <Sun v-if="dark" :size="14" /><Moon v-else :size="14" />
        </button>
        <time data-status-clock class="ml-1 shrink-0 font-medium text-ink tabular-nums">{{
          statusTime
        }}</time>
      </div>
    </header>
    <main class="relative min-h-0 flex-1">
      <div v-show="!focus" class="h-full" :inert="!!active && (phone || focus)">
        <DesktopV5
          :position="desktopPosition"
          :can-choose-project="canScope"
          @choose-project="projectPicker?.showForDesktop()"
        >
          <template #controls>
            <DesktopControls
              v-model:position="desktopPosition"
              :native="native"
              :maximized="maximized"
              :can-focus="tabs.length > 0"
              @focus-app="focusApp"
              @more-settings="requestWindow({ type: 'open', target: { name: 'settings' } })"
            />
          </template>
        </DesktopV5>
      </div>
      <ApplicationWindow
        v-for="(item, index) in frames"
        :key="item.id"
        :item="item"
        :screen="screen"
        :index="index"
        :project="projectTitle(item.path)"
        :label="windowApp(item.path)?.label"
        :active="active?.id === item.id"
        :closing="closing.has(item.id)"
        @closed="finishClose(item.id)"
        :phone="phone"
        :focus="focus"
        @activate="requestWindow({ type: 'activate', id: item.id })"
        @close="requestWindow({ type: 'close', id: item.id })"
        @minimize="requestWindow({ type: 'minimize', id: item.id })"
        @update="update(item.id, $event)"
        @open="requestWindow({ type: 'open', target: $event })"
        @change="changeWindow(item, $event)"
      />
      <RouterView v-if="$route.name === 'workbench'" name="catalog" @dismiss="dismissStudio" />
      <FunctionGenView />
    </main>
    <DesktopDock
      :items="dockItems"
      :toggle-pin="togglePin"
      :focus="focus"
      :switch-ready="switchReady"
      :window-title="projectTitle"
      @activate="requestWindow({ type: 'activate', id: $event })"
      @press="requestWindow({ type: 'pressDock', id: $event })"
      @desktop="requestWindow({ type: 'toggleDesktop' })"
      @search="palette?.show()"
      @exit-focus="focus = false"
    />
    <AppSwitcher
      v-if="selected"
      :ids="candidates"
      :selected="selected"
      :app-for="windowApp"
      @select="selectSwitch"
      @commit="commitSwitch"
      @cancel="cancel"
    />
    <WorkspaceSearch
      @open="requestWindow({ type: 'open', target: $event })"
      ref="palette"
      :projects="nodes"
      :link="link"
    />
  </div>
</template>
