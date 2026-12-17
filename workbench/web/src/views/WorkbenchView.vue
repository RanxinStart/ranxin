<script setup lang="ts">
import {
  ArrowDownWideNarrow,
  GalleryHorizontalEnd,
  Grid2X2,
  List,
  Search,
  SlidersHorizontal,
} from "@lucide/vue";
import { refDebounced } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { errorMessage, fetchProjects } from "@/api";
import AppFolderSurface from "@/components/desktop/AppFolderSurface.vue";
import { studioProjectId } from "@/components/desktop/desktopApps";
import ProjectCard from "@/components/project/ProjectCard.vue";
import StudioAppFolder from "@/components/project/StudioAppFolder.vue";
import StudioFolderFilters from "@/components/project/StudioFolderFilters.vue";
import StudioFolderState from "@/components/project/StudioFolderState.vue";
import { orderStudioProjects } from "@/components/project/studioSort";
import { useStudioTitles } from "@/composables/useStudioTitles";
import { usePreference } from "@/lib/desktopPreferences";

import { STATUS_CLASSES, STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

type StudioView = "folder" | "gallery" | "list";
const view = ref<StudioView>("folder");
const viewModes = [
  { value: "folder" as const, label: "App 文件夹", icon: Grid2X2 },
  { value: "gallery" as const, label: "封面图览", icon: GalleryHorizontalEnd },
  { value: "list" as const, label: "项目列表", icon: List },
];
const titles = useStudioTitles();
const emit = defineEmits<{ dismiss: [] }>();
const filtersOpen = ref(false);
const sortPreference = usePreference("ranxin:v5:studio:sort:1", "updatedAt");
const byCreation = computed(() => sortPreference.value === "createdAt");
const sortBy = computed(() => (byCreation.value ? "createdAt" : "updatedAt"));
const sortHint = computed(() =>
  byCreation.value
    ? "按项目清单的创建时间从新到旧排列，点击切换为最近修改"
    : "按项目清单的修改时间从新到旧排列，点击切换为最近创建",
);
const body = ref<HTMLElement>();
function toggleSort() {
  sortPreference.value = byCreation.value ? "updatedAt" : "createdAt";
  if (body.value) body.value.scrollTop = 0;
}
function isProjectEntry(path: string) {
  return Boolean(studioProjectId(path));
}
const controller = new AbortController();
const projects = ref<ProjectSummary[]>([]);
const loading = ref(true);
const error = ref("");
const search = ref("");
const debouncedSearch = refDebounced(search, 160);
const status = ref<"" | ArtifactStatus>("");
const version = ref("");
const pendingOnly = ref(false);
const filtered = computed(() => {
  const keyword = debouncedSearch.value.trim().toLowerCase();
  const matches = projects.value.filter(
    (project) =>
      (!status.value || project.status === status.value) &&
      (!version.value || project.versions.some((entry) => entry.key === version.value)) &&
      (!pendingOnly.value || project.pendingCount > 0) &&
      (!keyword || project.searchText.includes(keyword)),
  );
  return orderStudioProjects(matches, sortBy.value);
});
function resetFilters(): void {
  search.value = "";
  status.value = "";
  version.value = "";
  pendingOnly.value = false;
}
async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    projects.value = await fetchProjects(controller.signal);
    for (const project of projects.value) titles?.remember(project.id, project.title);
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
onBeforeUnmount(() => controller.abort());
</script>

<template>
  <AppFolderSurface
    title="创作空间"
    description="选择项目在独立窗口打开；按 Esc 收起文件夹。"
    data-studio-surface
    :is-entry="isProjectEntry"
    @dismiss="emit('dismiss')"
  >
    <template #toolbar>
      <label
        class="flex h-9 min-w-0 flex-1 items-center gap-1.5 rounded-full bg-ink/6 px-3 text-ink-soft focus-within:ring-2 focus-within:ring-accent max-[360px]:px-1.5"
      >
        <Search :size="15" class="hidden shrink-0 min-[360px]:block" />
        <input
          v-model="search"
          placeholder="搜索"
          type="search"
          aria-label="搜索任务或资源"
          class="min-w-0 flex-1 text-[13px] text-ink outline-none"
        >
      </label>
      <fieldset class="flex shrink-0 rounded-full bg-ink/6 p-0.5" aria-label="创作空间查看方式">
        <button
          v-for="mode in viewModes"
          :key="mode.value"
          :aria-label="mode.label"
          :aria-pressed="view === mode.value"
          :title="mode.label"
          type="button"
          class="grid size-8 place-items-center rounded-full text-ink-soft hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm max-[360px]:w-7 sm:w-10"
          @click="view = mode.value"
        >
          <component :is="mode.icon" :size="16" />
        </button>
      </fieldset>
      <button
        type="button"
        :data-studio-sort="sortBy"
        :aria-label="sortHint"
        :title="sortHint"
        class="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-full bg-ink/6 px-1.5 text-xs font-medium text-ink-soft hover:bg-surface/60 hover:text-ink sm:h-9 sm:px-3"
        @click="toggleSort"
      >
        <ArrowDownWideNarrow :size="15" class="hidden min-[395px]:block" />
        <span><span class="hidden sm:inline">最近</span>{{ byCreation ? "创建" : "修改" }}</span>
      </button>
      <button
        type="button"
        aria-label="项目统计和状态筛选"
        title="项目统计和状态筛选"
        :aria-expanded="filtersOpen"
        class="relative grid size-8 shrink-0 place-items-center rounded-full hover:bg-surface/60 aria-expanded:bg-surface/70 sm:size-9"
        @click="filtersOpen = !filtersOpen"
      >
        <SlidersHorizontal :size="16" />
        <span
          v-if="status || version || pendingOnly"
          class="absolute top-0.5 right-0.5 size-2 rounded-full bg-accent"
        />
      </button>
    </template>
    <div
      ref="body"
      data-studio-body
      class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pt-1 pb-4 sm:px-5 sm:pt-2 sm:pb-6"
      :class="{ 'studio-icon-body': view === 'folder' }"
    >
      <StudioFolderFilters
        v-if="filtersOpen && !loading && !error"
        v-model:version="version"
        v-model:status="status"
        v-model:pending-only="pendingOnly"
        :projects="projects"
      />
      <div
        v-if="!loading && !error && (search || status || version || pendingOnly)"
        class="mb-3 flex items-center justify-between px-2 text-xs text-ink-soft"
      >
        <span role="status">{{ filtered.length }} / {{ projects.length }} 项</span>
        <button type="button" class="p-1 text-accent hover:underline" @click="resetFilters">
          清除筛选
        </button>
      </div>
      <StudioFolderState
        v-if="loading || error || !filtered.length"
        :loading="loading"
        :error="error"
        :filtered-out="projects.length > 0"
        @retry="load"
      />
      <StudioAppFolder v-else-if="view === 'folder'" :projects="filtered" />
      <div
        v-else-if="view === 'gallery'"
        class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3"
      >
        <ProjectCard v-for="project in filtered" :key="project.id" :project="project" />
      </div>
      <nav
        v-else
        aria-label="创作列表"
        class="shrink-0 divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface/60"
      >
        <RouterLink
          v-for="p in filtered"
          :key="p.id"
          :to="`/projects/${p.id}`"
          class="flex flex-wrap items-center gap-2 px-4 py-3 hover:bg-accent-soft/60"
        >
          <strong class="min-w-0 flex-1 basis-36 truncate">{{ p.title }}</strong>
          <span class="text-xs text-ink-soft">
            {{ p.versionCount }}
            组版本 · {{ p.artifactCount }} 件资源 · {{ p.snapshotCount }} 快照
          </span>
          <span v-if="p.pendingCount" class="text-xs text-ochre"
            >{{ p.pendingCount }}
            待落盘</span
          >
          <span class="text-xs" :class="STATUS_CLASSES[p.status]">{{
            STATUS_OPTIONS.find((s) => s.value === p.status)?.label
          }}</span>
        </RouterLink>
      </nav>
    </div>
  </AppFolderSurface>
</template>
<style scoped>
.studio-icon-body {
  padding-bottom: 0.5rem;
  scrollbar-width: none;
}
.studio-icon-body::-webkit-scrollbar {
  display: none;
}
</style>
