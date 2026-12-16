<script setup lang="ts">
import { Columns2, Layers, Maximize, Minimize, Monitor, Moon, Search, Sun } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { onKeyStroke, useDark } from "@vueuse/core";
import { computed, ref } from "vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useWorkspace } from "@/composables/useWorkspace";
import DesktopV5 from "@/views/DesktopV5.vue";
import ApplicationWindow from "./ApplicationWindow.vue";
import WorkspaceSearch from "./WorkspaceSearch.vue";

const {
  frames,
  closing,
  finishClose,
  active,
  phone,
  focus,
  screen,
  nodes,
  map,
  error,
  open,
  activate,
  minimize,
  close,
  showDesktop,
  tile,
  link,
  projectTitle,
  activeProject,
  pick,
  update,
  canScope,
} = useWorkspace();
const dark = useDark({ storageKey: "ranxin:theme" });
const palette = ref<InstanceType<typeof WorkspaceSearch>>();
const options = computed(() => {
  const items = [
    { label: "全部项目", value: "" },
    ...nodes.value.map((n) => ({ label: n.name, value: n.dir, keywords: n.dir })),
  ];
  if (activeProject.value && !items.some((item) => item.value === activeProject.value))
    items.push({ label: activeProject.value, value: activeProject.value });
  return items;
});
const modal = () =>
  document.querySelector("dialog[open],[role=dialog],[data-reka-popper-content-wrapper]");
onKeyStroke(["k", "K"], (e) => {
  if ((e.ctrlKey || e.metaKey) && !e.isComposing && !modal()) {
    e.preventDefault();
    palette.value?.show();
  }
});
onKeyStroke("Escape", (e) => {
  if (!e.defaultPrevented && !modal() && focus.value) focus.value = false;
});
</script>
<template>
  <div class="rx-workspace flex h-dvh flex-col overflow-hidden bg-paper text-ink">
    <header
      v-if="!focus"
      class="relative z-50 flex h-12 shrink-0 items-center gap-1 border-b border-line bg-surface/90 px-2 md:gap-3 md:px-5"
    >
      <button
        type="button"
        aria-label="Ranxin 桌面"
        class="flex shrink-0 items-center gap-2 text-[17px] font-bold tracking-tight"
        @click="showDesktop"
      >
        <span
          class="grid size-7 place-items-center rounded-[9px] bg-linear-to-br from-[#516ac0] to-[#302d67] text-white shadow-sm"
          ><Layers :size="17" /></span
        >
        <span class="max-sm:hidden">Ranxin</span>
      </button>
      <span class="mx-1 h-4 w-px bg-line max-sm:hidden"></span>
      <SearchSelect
        v-if="canScope"
        :model-value="activeProject"
        :options="options"
        aria-label="当前项目"
        class="min-w-0 max-w-36 md:max-w-56"
        @update:model-value="pick(String($event))"
      />
      <span v-if="error" class="truncate text-xs text-ochre" :title="error">项目信息不可用</span>
      <span
        v-else-if="map?.branch"
        class="hidden truncate font-mono text-xs text-ink-soft lg:block"
        >{{
          map.branch
        }}</span
      >
      <div class="ml-auto flex shrink-0 items-center gap-1">
        <button
          type="button"
          title="全局搜索 Ctrl+K"
          class="mr-1 flex h-8 items-center gap-2 rounded-lg px-2 text-xs text-ink-soft hover:bg-accent-soft md:w-52 md:border md:border-line md:bg-paper"
          @click="palette?.show()"
        >
          <Search :size="15" /><span class="max-md:hidden">搜索工作区</span
          ><kbd class="ml-auto font-mono text-[11px] max-md:hidden">Ctrl K</kbd>
        </button>
        <button type="button" title="显示桌面" class="shell-control" @click="showDesktop">
          <Monitor :size="17" />
        </button>
        <button
          v-if="!phone"
          type="button"
          class="shell-control disabled:opacity-40"
          title="最近两个窗口左右平铺"
          :disabled="frames.filter((t) => !t.minimized).length < 2"
          @click="tile"
        >
          <Columns2 :size="17" />
        </button>
        <button
          v-if="active"
          type="button"
          title="专注模式"
          class="shell-control"
          @click="focus = true"
        >
          <Maximize :size="16" />
        </button>
        <button type="button" title="切换主题" class="shell-control" @click="dark = !dark">
          <Sun v-if="dark" :size="17" /><Moon v-else :size="17" />
        </button>
      </div>
    </header>
    <main class="relative min-h-0 flex-1">
      <div v-show="!focus" class="h-full" :inert="!!active && (phone || focus)"><DesktopV5 /></div>
      <ApplicationWindow
        v-for="(item, index) in frames"
        :key="item.id"
        :item="item"
        :screen="screen"
        :index="index"
        :project="projectTitle(item.path)"
        :active="active?.id === item.id"
        :closing="closing.has(item.id)"
        @closed="finishClose(item.id)"
        :phone="phone"
        :focus="focus"
        @activate="activate(item.id)"
        @close="close(item.id)"
        @minimize="minimize(item.id)"
        @update="update(item.id, $event)"
        @open="open"
        @change="Object.assign(item, $event)"
      />
      <FunctionGenView />
    </main>
    <button
      v-if="focus"
      type="button"
      class="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-full border border-line bg-surface px-4 py-2 text-xs shadow-lg"
      @click="focus = false"
    >
      <Minimize :size="14" />退出专注 · Esc
    </button>
    <WorkspaceSearch @open="open" ref="palette" :projects="nodes" :link="link" />
  </div>
</template>
