<script setup lang="ts">
import {
  Archive,
  ArrowDownWideNarrow,
  GalleryHorizontalEnd,
  Grid2X2,
  List,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from "@lucide/vue";
import { refDebounced } from "@vueuse/core";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { deleteArchivedProjects, errorMessage, fetchProjects, setProjectStatus } from "@/api";
import AppFolderSurface from "@/components/desktop/AppFolderSurface.vue";
import { studioProjectId } from "@/components/desktop/desktopApps";
import { deletableSelection } from "@/components/project/archiveFolder";
import ProjectCard from "@/components/project/ProjectCard.vue";
import StudioAppFolder from "@/components/project/StudioAppFolder.vue";
import StudioFolderFilters from "@/components/project/StudioFolderFilters.vue";
import StudioFolderState from "@/components/project/StudioFolderState.vue";
import { orderStudioProjects } from "@/components/project/studioSort";
import { useStudioTitles } from "@/composables/useStudioTitles";
import { usePreference } from "@/lib/desktopPreferences";
import { STATUS_CLASSES, STATUS_OPTIONS } from "@/lib/status";
import ArchiveDeleteDialog from "@/popup/archive/ArchiveDeleteDialog.vue";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

type StudioView = "folder" | "gallery" | "list" | "archive";
const view = ref<StudioView>("folder");
const viewModes = [
  { value: "folder" as const, label: "App 文件夹", icon: Grid2X2 },
  { value: "gallery" as const, label: "封面图览", icon: GalleryHorizontalEnd },
  { value: "list" as const, label: "项目列表", icon: List },
  { value: "archive" as const, label: "归档文件夹", icon: Archive },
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
    // Drop selections that no longer point at an archived project.
    const archivedIds = new Set(
      projects.value.filter((p) => p.status === "archived").map((p) => p.id),
    );
    selection.value = new Set([...selection.value].filter((id) => archivedIds.has(id)));
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}

const selection = ref<Set<string>>(new Set());
const confirmOpen = ref(false);
const archiveBusy = ref(false);
const archiveError = ref("");
const archivedVisible = computed(() =>
  orderStudioProjects(
    filtered.value.filter((p) => p.status === "archived"),
    sortBy.value,
  ),
);
const activeVisible = computed(() =>
  orderStudioProjects(
    filtered.value.filter((p) => p.status !== "archived"),
    sortBy.value,
  ),
);
const deletableIds = computed(() => deletableSelection(projects.value, selection.value));
const deletableProjects = computed(() =>
  projects.value.filter((p) => deletableIds.value.includes(p.id)),
);
const allSelected = computed(
  () =>
    archivedVisible.value.length > 0 &&
    archivedVisible.value.every((p) => selection.value.has(p.id)),
);

function toggleSelection(id: string): void {
  const next = new Set(selection.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selection.value = next;
}
function toggleAll(): void {
  const next = new Set(selection.value);
  if (allSelected.value) {
    for (const project of archivedVisible.value) next.delete(project.id);
  } else {
    for (const project of archivedVisible.value) next.add(project.id);
  }
  selection.value = next;
}
async function changeStatus(id: string, target: ArtifactStatus): Promise<void> {
  if (archiveBusy.value) return;
  archiveBusy.value = true;
  archiveError.value = "";
  try {
    await setProjectStatus(id, target);
    await load();
  } catch (caught) {
    archiveError.value = errorMessage(caught);
  } finally {
    archiveBusy.value = false;
  }
}
function askDelete(): void {
  if (archiveBusy.value || deletableIds.value.length === 0) return;
  archiveError.value = "";
  confirmOpen.value = true;
}
async function confirmDelete(): Promise<void> {
  if (archiveBusy.value) return;
  const ids = [...deletableIds.value];
  if (!ids.length) {
    confirmOpen.value = false;
    return;
  }
  archiveBusy.value = true;
  archiveError.value = "";
  try {
    await deleteArchivedProjects(ids);
    confirmOpen.value = false;
    await load();
  } catch (caught) {
    confirmOpen.value = false;
    archiveError.value = errorMessage(caught);
  } finally {
    archiveBusy.value = false;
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
      <template v-if="view === 'archive' && !loading && !error">
        <div class="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-surface/45 p-3 text-xs">
          <p class="w-full text-ink-soft">
            归档的项目不会显示在项目入口之外。可取消归档恢复为草稿，或勾选后永久删除目录与登记。
          </p>
          <button
            v-if="archivedVisible.length"
            type="button"
            class="rounded-full border border-line px-2.5 py-1 hover:bg-paper"
            :aria-pressed="allSelected"
            @click="toggleAll"
          >
            {{ allSelected ? "取消全选" : "全选" }}
          </button>
          <button
            type="button"
            data-studio-archive-delete
            class="flex items-center gap-1 rounded-full bg-ochre/12 px-2.5 py-1 text-ochre hover:bg-ochre/20 disabled:cursor-not-allowed disabled:opacity-40"
            :disabled="!deletableIds.length || archiveBusy"
            @click="askDelete"
          >
            <Trash2 :size="13" aria-hidden="true" />批量删除 {{ deletableIds.length || "" }}
          </button>
          <span v-if="archiveError" role="alert" class="w-full text-ochre">{{ archiveError }}</span>
        </div>
        <p
          v-if="!archivedVisible.length"
          class="grid flex-1 place-items-center text-sm text-ink-soft"
          role="status"
        >
          {{
            search || status || version || pendingOnly
              ? "没有符合条件的归档项目"
              : "还没有归档的项目"
          }}
        </p>
        <ul v-else class="flex flex-col gap-1.5" aria-label="归档项目">
          <li
            v-for="project in archivedVisible"
            :key="project.id"
            class="flex items-center gap-2 rounded-xl bg-surface/60 px-3 py-2"
            :data-studio-archive-row="project.id"
          >
            <input
              type="checkbox"
              class="size-4 shrink-0 accent-ochre"
              :checked="selection.has(project.id)"
              :aria-label="`选择归档项目 ${project.title}`"
              @change="toggleSelection(project.id)"
            >
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-medium">{{ project.title }}</p>
              <p class="truncate font-mono text-[10px] text-ink-soft">
                {{ project.artifactCount }} 件资源 · {{ project.snapshotCount }} 快照 ·
                {{ project.id }}
              </p>
            </div>
            <button
              type="button"
              class="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-accent hover:bg-accent-soft disabled:opacity-40"
              :disabled="archiveBusy"
              :aria-label="`取消归档 ${project.title}`"
              @click="changeStatus(project.id, 'draft')"
            >
              <RotateCcw :size="13" aria-hidden="true" />取消归档
            </button>
          </li>
        </ul>
        <div v-if="activeVisible.length" class="mt-5">
          <h3 class="mb-2 px-1 text-xs font-semibold text-ink-soft">
            未归档项目 · {{ activeVisible.length }}
          </h3>
          <ul class="flex flex-col gap-1.5" aria-label="未归档项目">
            <li
              v-for="project in activeVisible"
              :key="project.id"
              class="flex items-center gap-2 rounded-xl bg-surface/40 px-3 py-2"
              :data-studio-archive-candidate="project.id"
            >
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm">{{ project.title }}</p>
                <p class="truncate font-mono text-[10px] text-ink-soft">
                  {{ STATUS_OPTIONS.find((s) => s.value === project.status)?.label }} ·
                  {{ project.artifactCount }} 件资源 · {{ project.id }}
                </p>
              </div>
              <button
                type="button"
                class="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-soft hover:bg-accent-soft hover:text-accent disabled:opacity-40"
                :disabled="archiveBusy"
                :aria-label="`归档 ${project.title}`"
                @click="changeStatus(project.id, 'archived')"
              >
                <Archive :size="13" aria-hidden="true" />归档
              </button>
            </li>
          </ul>
        </div>
      </template>
      <StudioFolderState
        v-else-if="loading || error || !filtered.length"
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
  <ArchiveDeleteDialog
    :open="confirmOpen"
    :projects="deletableProjects"
    :busy="archiveBusy"
    @cancel="confirmOpen = false"
    @confirm="confirmDelete"
  />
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
