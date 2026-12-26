<script setup lang="ts">
import {
  Archive,
  ArrowDownWideNarrow,
  GalleryHorizontalEnd,
  Grid2X2,
  List,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  X,
} from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import { deleteArchivedProjects, errorMessage, fetchProjects, setProjectStatus } from "@/api";
import AppFolderItemMenu from "@/components/desktop/AppFolderItemMenu.vue";
import AppFolderSearch from "@/components/desktop/AppFolderSearch.vue";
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
import { STATUS_CLASSES, STATUS_LABELS, STATUS_OPTIONS } from "@/lib/status";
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
const status = ref<"" | ArtifactStatus>("");
const version = ref("");
const pendingOnly = ref(false);
const keyword = computed(() => search.value.trim().toLowerCase());
const filterCount = computed(
  () => Number(Boolean(status.value)) + Number(Boolean(version.value)) + Number(pendingOnly.value),
);
const inArchive = computed(() => view.value === "archive");
const scoped = computed(() =>
  projects.value.filter((project) => (project.status === "archived") === inArchive.value),
);
const versionLabel = computed(
  () =>
    scoped.value
      .map((project) => project.versions.find((entry) => entry.key === version.value)?.label)
      .find(Boolean) ?? version.value,
);
const matches = (project: ProjectSummary) =>
  (!status.value || project.status === status.value) &&
  (!version.value || project.versions.some((entry) => entry.key === version.value)) &&
  (!pendingOnly.value || project.pendingCount > 0) &&
  (!keyword.value || project.searchText.includes(keyword.value));
const visible = computed(() => orderStudioProjects(scoped.value.filter(matches), sortBy.value));
const resultCount = computed(() =>
  loading.value || error.value
    ? undefined
    : filterCount.value || keyword.value
      ? `${visible.value.length} / ${scoped.value.length} 项`
      : `${scoped.value.length} 项`,
);
watch([search, status, version, pendingOnly, view], () => {
  if (body.value) body.value.scrollTop = 0;
});
function selectView(next: StudioView) {
  if ((next === "archive") !== inArchive.value) resetFilters();
  view.value = next;
}
function resetFilters(): void {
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
const archivedVisible = computed(() => (inArchive.value ? visible.value : []));
const activeVisible = computed(() => (inArchive.value ? [] : visible.value));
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
    description="搜索、筛选或切换项目视图。点击项目打开，右键或 Shift+F10 可归档。按 Esc 收起文件夹。"
    data-studio-surface
    :is-entry="isProjectEntry"
    @dismiss="emit('dismiss')"
  >
    <template #search>
      <AppFolderSearch
        v-model="search"
        label="搜索任务或资源"
        placeholder="搜索任务或资源"
        :count="resultCount"
      />
    </template>
    <template #toolbar>
      <fieldset
        class="mr-auto flex shrink-0 rounded-full bg-ink/6 p-0.5"
        aria-label="创作空间查看方式"
      >
        <button
          v-for="mode in viewModes"
          :key="mode.value"
          :aria-label="mode.label"
          :aria-pressed="view === mode.value"
          :title="mode.label"
          type="button"
          class="grid size-8 place-items-center rounded-full text-ink-soft hover:text-ink aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm max-[360px]:w-7 sm:w-10"
          @click="selectView(mode.value)"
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
        :aria-label="filterCount ? `项目筛选，已启用 ${filterCount} 项` : '项目筛选'"
        title="项目筛选"
        :aria-expanded="filtersOpen"
        class="relative grid size-8 shrink-0 place-items-center rounded-full bg-ink/6 text-ink-soft hover:bg-surface/65 aria-expanded:bg-accent-soft aria-expanded:text-accent sm:size-9"
        @click="filtersOpen = !filtersOpen"
      >
        <SlidersHorizontal :size="16" aria-hidden="true" />
        <span
          v-if="filterCount"
          class="absolute -top-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-semibold text-white"
          aria-hidden="true"
          >{{
            filterCount
          }}</span
        >
      </button>
    </template>
    <template v-if="!loading && !error && (filtersOpen || filterCount)" #filters>
      <StudioFolderFilters
        v-if="filtersOpen"
        v-model:version="version"
        v-model:status="status"
        v-model:pending-only="pendingOnly"
        :projects="scoped"
        :archive="inArchive"
        :filtered="filterCount > 0"
        @clear="resetFilters"
      />
      <div v-else class="flex flex-wrap items-center gap-1.5 px-0.5 text-xs text-ink-soft">
        <span class="sr-only">已启用 {{ filterCount }} 项筛选</span>
        <button
          v-if="status"
          type="button"
          class="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-accent"
          :aria-label="`移除状态筛选：${STATUS_LABELS[status]}`"
          @click="status = ''"
        >
          {{ STATUS_LABELS[status] }}<X :size="12" aria-hidden="true" />
        </button>
        <button
          v-if="version"
          type="button"
          class="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-accent"
          :aria-label="`移除版本筛选：${versionLabel}`"
          @click="version = ''"
        >
          <span class="truncate">{{ versionLabel }}</span><X
            :size="12"
            class="shrink-0"
            aria-hidden="true"
          />
        </button>
        <button
          v-if="pendingOnly"
          type="button"
          class="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-1 text-accent"
          aria-label="移除仅待落盘筛选"
          @click="pendingOnly = false"
        >
          仅待落盘<X :size="12" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="ml-auto rounded-full px-2 py-1 text-accent hover:bg-accent-soft"
          @click="resetFilters"
        >
          清除筛选
        </button>
      </div>
    </template>
    <div
      ref="body"
      data-studio-body
      class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain pt-1"
    >
      <p v-if="archiveError" class="mb-2 px-2 text-xs text-ochre" role="alert">
        {{ archiveError }}
      </p>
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
        </div>
        <p
          v-if="!archivedVisible.length"
          class="grid flex-1 place-items-center text-sm text-ink-soft"
          role="status"
        >
          {{ keyword || filterCount ? "没有符合条件的归档项目" : "还没有归档的项目" }}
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
      </template>
      <StudioFolderState
        v-else-if="loading || error || !activeVisible.length"
        :loading="loading"
        :error="error"
        :filtered-out="scoped.length > 0 && Boolean(keyword || filterCount)"
        @retry="load"
      />
      <StudioAppFolder
        v-else-if="view === 'folder'"
        :projects="activeVisible"
        :archive-busy="archiveBusy"
        @archive="changeStatus($event, 'archived')"
      />
      <div
        v-else-if="view === 'gallery'"
        class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3"
      >
        <AppFolderItemMenu
          v-for="project in activeVisible"
          :key="project.id"
          action-label="归档"
          :disabled="archiveBusy"
          @select="changeStatus(project.id, 'archived')"
        >
          <ProjectCard :project="project" />
        </AppFolderItemMenu>
      </div>
      <nav
        v-else
        aria-label="创作列表"
        class="shrink-0 divide-y divide-line/70 overflow-hidden rounded-2xl bg-surface/60"
      >
        <AppFolderItemMenu
          v-for="p in activeVisible"
          :key="p.id"
          action-label="归档"
          :disabled="archiveBusy"
          @select="changeStatus(p.id, 'archived')"
        >
          <RouterLink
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
        </AppFolderItemMenu>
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
