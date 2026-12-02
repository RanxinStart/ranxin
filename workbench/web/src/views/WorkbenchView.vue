<script setup lang="ts">
import { refDebounced } from "@vueuse/core";
import { computed, onMounted, ref, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { errorMessage, fetchProjects } from "@/api";
import ProjectCard from "@/components/project/ProjectCard.vue";
import { compareVersionKeys } from "@/lib/format";
import { STATUS_CLASSES, STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

const route = useRoute();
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
  <div class="min-h-0 min-w-0 flex-1 overflow-y-auto" :class="overview ? '' : 'flex flex-col'">
    <div :class="overview ? 'mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10' : 'contents'">
      <section v-if="overview" aria-labelledby="overview-title" class="pb-4 sm:pb-5">
        <h1 id="overview-title" class="text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
          任务总览
        </h1>
        <dl
          v-if="!loading && !error"
          class="panel mt-5 grid grid-cols-2 gap-px overflow-hidden bg-line sm:grid-cols-4"
        >
          <div class="flex flex-col-reverse bg-surface px-4 py-3 sm:px-5">
            <dt class="text-xs text-ink-soft">任务</dt>
            <dd class="text-2xl font-semibold tabular-nums">{{ projects.length }}</dd>
          </div>
          <div class="flex flex-col-reverse bg-surface px-4 py-3 sm:px-5">
            <dt class="text-xs text-ink-soft">已登记资源</dt>
            <dd class="text-2xl font-semibold tabular-nums">{{ totals.artifacts }}</dd>
          </div>
          <div class="flex flex-col-reverse bg-surface px-4 py-3 sm:px-5">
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
                class="flex min-h-full w-full flex-col px-4 py-3 text-left enabled:hover:bg-accent-soft disabled:cursor-default sm:px-5"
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
      </section>
      <div :class="overview ? 'py-4 sm:py-5' : 'shrink-0 border-b border-line px-4 py-4'">
        <div class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 v-if="overview" class="text-xl font-semibold tracking-tight">创作任务</h2>
          <h2 v-else class="text-base font-semibold">任务</h2>
          <span v-if="!loading && !error" class="text-xs text-ink-soft" role="status"
            >{{ filtered.length }}
            / {{ projects.length }} 项</span
          >
        </div>
        <div
          class="grid grid-cols-2 gap-2"
          :class="overview ? 'sm:grid-cols-[minmax(0,1fr)_auto_auto]' : ''"
        >
          <label class="col-span-2 block" :class="overview ? 'sm:col-span-1' : ''"
            ><span class="sr-only">搜索任务或资源</span>
            <input v-model="search" type="search" class="field" placeholder="搜索任务或资源"></label
          >
          <label v-if="!overview"
            ><span class="sr-only">按任务状态筛选</span
            ><select v-model="status" class="field">
              <option value="">全部状态</option>
              <option v-for="item in STATUS_OPTIONS" :key="item.value" :value="item.value">
                {{ item.label }}
              </option>
            </select></label
          >
          <label
            ><span class="sr-only">按版本筛选</span
            ><select v-model="version" class="field">
              <option value="">全部版本</option>
              <option v-for="item in versionOptions" :key="item.key" :value="item.key">
                {{ item.label }}
              </option>
            </select></label
          >
          <button
            v-if="search || status || version || pendingOnly"
            type="button"
            class="btn-quiet justify-center"
            :class="overview ? 'col-span-2 sm:col-span-1' : 'col-span-2'"
            @click="resetFilters"
          >
            清除筛选
          </button>
        </div>
      </div>
      <div
        v-if="overview"
        class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-4"
      >
        <ProjectCard v-for="project in filtered" :key="project.id" :project="project" />
      </div>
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
