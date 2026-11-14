<script setup lang="ts">
import { refDebounced } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { errorMessage, fetchProjects } from "@/api";
import { compareVersionKeys } from "@/lib/format";
import { STATUS_OPTIONS } from "@/lib/status";
import type { ArtifactStatus, ProjectSummary } from "@/types/workbench";

const route = useRoute();
const projects = ref<ProjectSummary[]>([]);
const loading = ref(true);
const error = ref("");
const search = ref("");
const debouncedSearch = refDebounced(search, 160);
const status = ref<"" | ArtifactStatus>("");
const version = ref("");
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
      (!keyword || project.searchText.includes(keyword)),
  );
});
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
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <div class="shrink-0 border-b border-line px-4 py-4">
      <div class="mb-3 flex items-baseline justify-between">
        <h1 class="font-serif text-lg">任务</h1>
        <span class="text-xs text-ink-soft">{{ filtered.length }} / {{ projects.length }}</span>
      </div>
      <label class="block"
        ><span class="sr-only">搜索任务或资源</span>
        <input v-model="search" type="search" class="field" placeholder="搜索任务或资源"></label
      >
      <div class="mt-2 grid grid-cols-2 gap-2">
        <label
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
      </div>
    </div>
    <nav aria-label="任务列表" class="min-h-0 flex-1 overflow-y-auto p-2">
      <p v-if="loading" class="p-3 text-sm text-ink-soft">正在读取任务…</p>
      <div v-else-if="error" class="p-3 text-sm">
        <p>{{ error }}</p>
        <button class="btn-quiet mt-2" type="button" @click="load">重新加载</button>
      </div>
      <p v-else-if="!filtered.length" class="p-3 text-sm text-ink-soft">
        {{ projects.length ? "没有符合条件的任务" : "还没有任务，可通过对话保存作品到工作台。" }}
      </p>
      <RouterLink
        v-for="project in filtered"
        :key="project.id"
        :to="`/projects/${project.id}`"
        class="mb-1 block border-l-2 px-3 py-3 text-left hover:bg-green-soft/70"
        :class="
          route.params.id === project.id ? 'border-green bg-green-soft' : 'border-transparent'
        "
        :aria-current="route.params.id === project.id ? 'page' : undefined"
      >
        <span class="block truncate font-medium">{{ project.title }}</span>
        <span class="mt-1 block truncate text-xs text-ink-soft"
          >{{ project.id }}
          · {{ project.artifactCount }} 件资源</span
        >
      </RouterLink>
    </nav>
  </div>
</template>
