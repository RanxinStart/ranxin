<script setup lang="ts">
import { LayoutGrid, SearchX } from "@lucide/vue";
import { computed, ref } from "vue";
import AppFolderGrid from "./AppFolderGrid.vue";
import AppFolderSearch from "./AppFolderSearch.vue";
import AppFolderSurface from "./AppFolderSurface.vue";
import AppIcon from "./AppIcon.vue";
import { desktopApps, groups } from "./desktopApps";

const emit = defineEmits<{ launch: [path: string] }>();
const open = ref(false);
const search = ref("");
const category = ref("");
const launcher = ref<HTMLButtonElement>();
const grid = ref<InstanceType<typeof AppFolderGrid>>();
const catalog = desktopApps.map((app) => ({
  app,
  group: groups.find((group) => group.paths.includes(app.path))?.name ?? "其他",
}));
const groupNames = [
  "",
  ...groups.flatMap(({ name }) => (catalog.some(({ group }) => group === name) ? [name] : [])),
  ...(catalog.some(({ group }) => group === "其他") ? ["其他"] : []),
];
const entries = computed(() => {
  const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.flatMap(({ app, group }) => {
    if (category.value && category.value !== group) return [];
    const keywords = `${app.label} ${app.path} ${group}`.toLowerCase();
    if (!terms.every((term) => keywords.includes(term))) return [];
    return [{ ...app, data: { "data-app-drawer-launch": app.path } }];
  });
});
function reset() {
  search.value = "";
  category.value = "";
}
function openFolder() {
  reset();
  open.value = true;
}
function handleSearch(event: KeyboardEvent, select: (path: string) => void) {
  if (event.isComposing || !entries.value.length) return;
  const first = entries.value[0];
  if (event.key === "Enter" && first) select(first.path);
  else if (event.key === "ArrowDown") grid.value?.focusEntry("first");
  else if (event.key === "ArrowUp") grid.value?.focusEntry("last");
  else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>

<template>
  <button
    ref="launcher"
    type="button"
    aria-label="更多 App"
    title="更多 App"
    aria-haspopup="dialog"
    :aria-expanded="open"
    data-more-apps
    class="group flex min-w-0 flex-col items-center gap-2 self-start rounded-xl px-1"
    @click="openFolder"
  >
    <AppIcon
      :app="{ icon: LayoutGrid, colors: 'from-[#7b82a7] to-[#484d78]' }"
      class="[--rx-app-icon-size:clamp(46px,8.5cqw,64px)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-95"
    />
    <span class="whitespace-nowrap text-xs font-medium group-hover:text-accent">更多 App</span>
  </button>
  <AppFolderSurface
    v-if="open"
    title="更多 App"
    description="查找工作台应用，选择后打开。按 Esc 收起文件夹。"
    data-more-apps-surface
    :trigger="launcher"
    focus-search
    @dismiss="open = false"
    @launch="emit('launch', $event)"
  >
    <template #search="{ select }">
      <AppFolderSearch
        v-model="search"
        label="搜索全部应用"
        placeholder="搜索 App"
        :count="`${entries.length} 项`"
        @keydown="handleSearch($event, select)"
      />
    </template>
    <template #filters>
      <fieldset class="flex min-w-0 flex-wrap items-center gap-1.5" aria-label="应用分类">
        <button
          v-for="name in groupNames"
          :key="name"
          type="button"
          class="rounded-full px-2.5 py-1.5 text-xs font-medium text-ink-soft hover:bg-surface/70 aria-pressed:bg-accent-soft aria-pressed:text-accent"
          :aria-pressed="category === name"
          @click="category = name"
        >
          {{ name || "全部" }}
        </button>
      </fieldset>
    </template>
    <template #default="{ select }">
      <AppFolderGrid
        v-if="entries.length"
        ref="grid"
        data-app-drawer-grid
        label="全部 App"
        :items="entries"
        button-items
        @launch="select"
      />
      <div v-else class="grid min-h-0 flex-1 place-items-center px-4 py-3 text-center">
        <div class="flex flex-col items-center gap-2 text-sm text-ink-soft">
          <SearchX :size="24" aria-hidden="true" />
          <p role="status">没有符合条件的应用</p>
          <button
            type="button"
            class="rounded-full px-3 py-1.5 text-xs text-accent hover:bg-accent-soft"
            @click="reset"
          >
            清除筛选
          </button>
        </div>
      </div>
    </template>
  </AppFolderSurface>
</template>
