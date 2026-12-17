<script setup lang="ts">
import { refDebounced, useStorage } from "@vueuse/core";
import { computed, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { errorMessage, fetchProjects } from "@/api";
import ProjectCard from "@/components/project/ProjectCard.vue";
import StudioAppFolder from "@/components/project/StudioAppFolder.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useStudioTitles } from "@/composables/useStudioTitles";

import { compareVersionKeys } from "@/lib/format";
import { STATUS_CLASSES, STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

type StudioView = "folder" | "gallery" | "list";
const view = useStorage<StudioView>("ranxin:v5:studio:mode", "folder");
const viewModes = [
  { value: "folder" as const, label: "App 文件夹" },
  { value: "gallery" as const, label: "封面图览" },
  { value: "list" as const, label: "项目列表" },
];
const route = useRoute();
const titles = useStudioTitles();
const overview = computed(() => !route.params.id);
const projects = ref<ProjectSummary[]>([]);
const loading = ref(true);
const error = ref("");
const search = ref("");
const debouncedSearch = refDebounced(search, 160);
const status = ref<"" | ArtifactStatus>("");
const version = ref("");
const pendingOnly = ref(false);
const totals = computed(() =>
  projects.value.reduce(
    (counts, project) => {
      counts.artifacts += project.artifactCount;
      counts.snapshots += project.snapshotCount;
      counts.pending += project.pendingCount;
      counts.status[project.status] += 1;
      return counts;
    },
    {
      artifacts: 0,
      snapshots: 0,
      pending: 0,
      status: { draft: 0, selected: 0, archived: 0, discarded: 0 },
    },
  ),
);
const versionOptions = computed(() => {
  const options = new Map<string, string>();
  for (const project of projects.value) {
    for (const entry of project.versions) options.set(entry.key, entry.label);
  }
  return [...options.entries()]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => compareVersionKeys(a.key, b.key));
});
const filtered = computed(() => {
  const keyword = debouncedSearch.value.trim().toLowerCase();
  return projects.value.filter(
    (project) =>
      (!status.value || project.status === status.value) &&
      (!version.value || project.versions.some((entry) => entry.key === version.value)) &&
      (!pendingOnly.value || project.pendingCount > 0) &&
      (!keyword || project.searchText.includes(keyword)),
  );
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
    projects.value = await fetchProjects();
    for (const project of projects.value) titles?.remember(project.id, project.title);
  } catch (caught) {
    error.value = errorMessage(caught);
  } finally {
    loading.value = false;
  }
}
onMounted(load);
watch(overview, (isOverview) => {
  if (isOverview) void load();
});
</script>

<template>
  <div
    class="@container min-h-0 min-w-0 flex-1 overflow-y-auto"
    :class="overview ? '' : 'flex flex-col'"
  >
    <div :class="overview ? 'px-4 py-4 @min-[640px]:px-6' : 'contents'">
      <section v-if="overview" aria-labelledby="overview-title" class="pb-2">
        <p class="text-xs font-medium text-ink-soft">App 文件夹</p>
        <h1 id="overview-title" class="mt-1 text-2xl font-semibold tracking-tight">创作空间</h1>
        <p class="mt-1 text-xs text-ink-soft">每个创作项目都是一个二级 App，点击图标独立打开。</p>
        <details class="mt-3">
          <summary
            class="w-fit cursor-pointer rounded-md px-2 py-1 text-xs text-ink-soft hover:bg-accent-soft"
          >
            项目统计和状态筛选
          </summary>
          <dl
            v-if="!loading && !error"
            class="panel mt-5 grid grid-cols-2 gap-px overflow-hidden bg-line @min-[640px]:grid-cols-4"
          >
            <div class="flex flex-col-reverse bg-surface px-4 py-3 @min-[640px]:px-5">
              <dt class="text-xs text-ink-soft">任务</dt>
              <dd class="text-2xl font-semibold tabular-nums">{{ projects.length }}</dd>
            </div>
            <div class="flex flex-col-reverse bg-surface px-4 py-3 @min-[640px]:px-5">
              <dt class="text-xs text-ink-soft">已登记资源</dt>
              <dd class="text-2xl font-semibold tabular-nums">{{ totals.artifacts }}</dd>
            </div>
            <div class="flex flex-col-reverse bg-surface px-4 py-3 @min-[640px]:px-5">
              <dt class="text-xs text-ink-soft">历史快照</dt>
              <dd class="text-2xl font-semibold tabular-nums">{{ totals.snapshots }}</dd>
            </div>
            <div class="bg-surface">
              <dt class="sr-only">待落盘资源</dt>
              <dd>
                <button
                  type="button"
                  :aria-pressed="pendingOnly"
                  :disabled="!totals.pending"
                  class="flex min-h-full w-full flex-col px-4 py-3 text-left enabled:hover:bg-accent-soft disabled:cursor-default @min-[640px]:px-5"
                  :class="pendingOnly ? 'bg-accent-soft text-accent' : 'text-ink'"
                  @click="pendingOnly = !pendingOnly"
                >
                  <span class="text-2xl font-semibold tabular-nums">{{ totals.pending }}</span>
                  <span class="text-xs text-ink-soft"
                    >待落盘<span v-if="totals.pending"> · 筛选任务</span></span
                  >
                </button>
              </dd>
            </div>
          </dl>
          <div v-if="projects.length && !loading && !error" class="mt-4">
            <div class="flex h-1.5 overflow-hidden rounded-sm bg-paper-deep" aria-hidden="true">
              <span
                v-for="item in STATUS_OPTIONS"
                :key="item.value"
                :class="STATUS_CLASSES[item.value]"
                :style="{ flexGrow: totals.status[item.value], backgroundColor: 'currentColor' }"
              />
            </div>
            <fieldset class="mt-3 flex flex-wrap gap-2">
              <legend class="sr-only">按任务状态筛选</legend>
              <button
                v-for="item in STATUS_OPTIONS"
                :key="item.value"
                class="rounded-md border px-2.5 py-1 text-xs hover:border-ink-soft"
                :class="[
                  STATUS_CLASSES[item.value],
                  status === item.value ? 'border-current font-semibold' : 'border-transparent',
                ]"
                type="button"
                :aria-pressed="status === item.value"
                @click="status = status === item.value ? '' : item.value"
              >
                {{ item.label }} {{ totals.status[item.value] }}
              </button>
            </fieldset>
          </div>
        </details>
      </section>
      <div :class="overview ? 'py-4 @min-[640px]:py-5' : 'shrink-0 border-b border-line px-4 py-4'">
        <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 v-if="overview" class="text-base font-semibold">二级 App</h2>
          <h2 v-else class="text-base font-semibold">任务</h2>
          <SearchSelect
            v-if="overview"
            v-model="view"
            :options="viewModes"
            size="compact"
            aria-label="创作空间查看方式"
            class="ml-auto"
          />
          <span v-if="!loading && !error" class="text-xs text-ink-soft" role="status"
            >{{ filtered.length }}
            / {{ projects.length }} 项</span
          >
        </div>
        <div
          class="grid grid-cols-2 gap-2"
          :class="overview ? '@min-[640px]:grid-cols-[minmax(0,1fr)_auto_auto]' : ''"
        >
          <label class="col-span-2 block" :class="overview ? '@min-[640px]:col-span-1' : ''"
            ><span class="sr-only">搜索任务或资源</span>
            <input v-model="search" type="search" class="field" placeholder="搜索任务或资源"></label
          >
          <div v-if="!overview">
            <SearchSelect
              v-model="status"
              class="w-full"
              aria-label="按任务状态筛选"
              :options="[{ value: '' as const, label: '全部状态' }, ...STATUS_OPTIONS]"
            />
          </div>
          <div>
            <SearchSelect
              v-model="version"
              class="w-full"
              aria-label="按版本筛选"
              :options="[
                { value: '', label: '全部版本' },
                ...versionOptions.map((v) => ({ value: v.key, label: v.label })),
              ]"
            />
          </div>
          <button
            v-if="search || status || version || pendingOnly"
            type="button"
            class="btn-quiet justify-center"
            :class="overview ? 'col-span-2 @min-[640px]:col-span-1' : 'col-span-2'"
            @click="resetFilters"
          >
            清除筛选
          </button>
        </div>
      </div>
      <StudioAppFolder v-if="overview && view === 'folder'" :projects="filtered" />
      <div
        v-else-if="overview && view === 'gallery'"
        class="grid gap-4"
        :class="'grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))]'"
      >
        <ProjectCard v-for="project in filtered" :key="project.id" :project="project" />
      </div>
      <nav v-else-if="overview" aria-label="创作列表" class="panel divide-y divide-line">
        <RouterLink
          v-for="p in filtered"
          :key="p.id"
          :to="'/projects/' + p.id"
          class="flex flex-wrap items-center gap-3 px-4 py-3 hover:bg-accent-soft/60"
          ><strong class="min-w-0 flex-1 basis-44 truncate">{{ p.title }}</strong
          ><span class="text-xs text-ink-soft"
            >{{ p.versionCount }}
            组版本 · {{ p.artifactCount }} 件资源 · {{ p.snapshotCount }} 快照</span
          ><span v-if="p.pendingCount" class="text-xs text-ochre">{{ p.pendingCount }} 待落盘</span
          ><span class="text-xs" :class="STATUS_CLASSES[p.status]">{{
            STATUS_OPTIONS.find((s) => s.value === p.status)?.label
          }}</span></RouterLink
        >
      </nav>
      <nav v-else aria-label="任务列表" class="min-h-0 flex-1 overflow-y-auto p-2">
        <RouterLink
          v-for="project in filtered"
          :key="project.id"
          :to="`/projects/${project.id}`"
          class="mb-1 block rounded-lg px-3 py-2.5 text-left hover:bg-accent-soft/70"
          :class="route.params.id === project.id ? 'bg-accent-soft text-accent' : ''"
          :aria-current="route.params.id === project.id ? 'page' : undefined"
        >
          <span class="block truncate font-medium">{{ project.title }}</span>
          <span class="mt-1 block text-xs text-ink-soft">
            {{ project.versionCount }}
            组版本 · {{ project.artifactCount }} 件资源
          </span>
        </RouterLink>
      </nav>
      <div
        v-if="loading || error || !filtered.length"
        :class="overview ? 'panel px-4 py-8 text-center' : 'px-4 py-3'"
      >
        <p v-if="loading" class="p-3 text-sm text-ink-soft">正在读取任务…</p>
        <div v-else-if="error" class="p-3 text-sm">
          <p>{{ error }}</p>
          <button class="btn-quiet mt-2" type="button" @click="load">重新加载</button>
        </div>
        <p v-else-if="!filtered.length" class="p-3 text-sm text-ink-soft">
          {{ projects.length ? "没有符合条件的任务" : "还没有任务，可通过对话保存作品到工作台。" }}
        </p>
      </div>
    </div>
  </div>
</template>
