<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchProject, fetchSnapshot } from "@/api";
import EmptyState from "@/components/base/EmptyState.vue";
import StatusTag from "@/components/base/StatusTag.vue";
import RecordSnapshotForm from "@/components/project/RecordSnapshotForm.vue";
import VersionDetail from "@/components/project/VersionDetail.vue";
import VersionRail from "@/components/project/VersionRail.vue";
import { formatDateTime } from "@/lib/format";
import type { ProjectDetail, SnapshotDetail, VersionView } from "@/types/workbench";

const route = useRoute();
const router = useRouter();

const id = computed(() => String(route.params.id ?? ""));
const project = ref<ProjectDetail | null>(null);
const snapshot = ref<SnapshotDetail | null>(null);
const activeVersionKey = ref<string | null>(null);
const activeSnapshotId = ref<string | null>(null);
const loading = ref(true);
const error = ref("");
const snapshotError = ref("");
const snapshotLoading = ref(false);
const formOpen = ref(false);
const mobileContent = ref(false);
const contentPanel = ref<HTMLElement | null>(null);

let requestToken = 0;
let projectRequestToken = 0;

const activeVersion = computed<VersionView | null>(
  () => project.value?.versions.find((version) => version.key === activeVersionKey.value) ?? null,
);

function latestVersion(data: ProjectDetail): VersionView | null {
  let latest: VersionView | null = null;
  for (const version of data.versions) {
    if (!latest || version.updatedAt > latest.updatedAt) latest = version;
  }
  return latest;
}

function activateVersion(key: string | null, syncQuery: boolean): void {
  activeVersionKey.value = key;
  activeSnapshotId.value = null;
  snapshot.value = null;
  snapshotError.value = "";
  requestToken += 1;
  snapshotLoading.value = false;
  if (syncQuery) {
    mobileContent.value = true;
    void router.push({ query: key ? { version: key } : {} });
  }
}

async function loadSnapshot(snapshotId: string): Promise<void> {
  const token = ++requestToken;
  snapshotLoading.value = true;
  snapshotError.value = "";
  try {
    const data = await fetchSnapshot(id.value, snapshotId);
    if (token === requestToken && activeSnapshotId.value === snapshotId) {
      snapshot.value = data;
    }
  } catch (caught) {
    if (token === requestToken) {
      snapshotError.value = errorMessage(caught);
      snapshot.value = null;
    }
  } finally {
    if (token === requestToken) {
      snapshotLoading.value = false;
    }
  }
}

function activateSnapshot(snapshotId: string, syncQuery: boolean): void {
  activeSnapshotId.value = snapshotId;
  activeVersionKey.value = null;
  snapshot.value = null;
  snapshotError.value = "";
  if (syncQuery) {
    mobileContent.value = true;
    void router.push({ query: { snapshot: snapshotId } });
  }
  void loadSnapshot(snapshotId);
}

function applyRouteQuery(data: ProjectDetail): void {
  const queryVersion = typeof route.query.version === "string" ? route.query.version : null;
  const querySnapshot = typeof route.query.snapshot === "string" ? route.query.snapshot : null;
  if (querySnapshot && data.snapshots.some((entry) => entry.id === querySnapshot)) {
    if (activeSnapshotId.value !== querySnapshot) activateSnapshot(querySnapshot, false);
    mobileContent.value = true;
    return;
  }
  const matchedVersion = data.versions.find((entry) => entry.key === queryVersion);
  const key = matchedVersion?.key ?? latestVersion(data)?.key ?? null;
  if (activeSnapshotId.value || activeVersionKey.value !== key) {
    activateVersion(key, false);
  }
  if (matchedVersion || !key) mobileContent.value = true;
}

async function load(): Promise<void> {
  const projectId = id.value;
  const token = ++projectRequestToken;
  loading.value = true;
  error.value = "";
  project.value = null;
  snapshot.value = null;
  activeVersionKey.value = null;
  activeSnapshotId.value = null;
  snapshotError.value = "";
  snapshotLoading.value = false;
  requestToken += 1;
  try {
    const data = await fetchProject(projectId);
    if (token !== projectRequestToken) return;
    project.value = data;
    applyRouteQuery(data);
  } catch (caught) {
    if (token === projectRequestToken) error.value = errorMessage(caught);
  } finally {
    if (token === projectRequestToken) loading.value = false;
  }
}

function onRecorded(recorded: SnapshotDetail): void {
  if (project.value) {
    project.value.snapshots = [
      {
        id: recorded.id,
        title: recorded.title,
        note: recorded.note,
        createdAt: recorded.createdAt,
        artifactCount: recorded.artifacts.length,
      },
      ...project.value.snapshots,
    ];
  }
  formOpen.value = false;
  activateSnapshot(recorded.id, true);
}

watch(
  id,
  () => {
    formOpen.value = false;
    mobileContent.value = false;
    if (id.value) void load();
    else {
      projectRequestToken += 1;
      requestToken += 1;
      project.value = null;
      loading.value = false;
    }
  },
  { immediate: true },
);

watch(
  () => [route.query.version, route.query.snapshot],
  () => {
    if (!project.value || loading.value) return;
    applyRouteQuery(project.value);
  },
);
watch([activeVersionKey, activeSnapshotId], () => contentPanel.value?.scrollTo(0, 0));
</script>

<template>
  <div class="flex h-full min-h-0 flex-col">
    <div v-if="loading" class="m-auto text-sm text-ink-soft">正在读取任务…</div>
    <EmptyState
      v-else-if="error || !project"
      class="m-auto"
      title="无法打开任务"
      :description="error || '任务不存在'"
      ><button class="btn-quiet" type="button" @click="load">重新加载</button></EmptyState
    >
    <template v-else>
      <header
        class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface/65 px-4 py-3 sm:px-5"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h1 class="min-w-0 break-words text-xl font-semibold tracking-tight">
              {{ project.title }}
            </h1>
            <StatusTag :status="project.status" />
          </div>
          <p class="text-xs text-ink-soft">
            {{ project.versions.length }} 组版本 · {{ project.artifacts.length }} 件资源 · 更新于
            <time :datetime="project.updatedAt">{{ formatDateTime(project.updatedAt) }}</time>
          </p>
        </div>
        <button
          type="button"
          class="btn-quiet"
          :aria-expanded="formOpen"
          @click="
            formOpen = !formOpen;
            if (formOpen) mobileContent = true;
          "
        >
          {{ formOpen ? "收起快照表单" : "记录当前快照" }}
        </button>
      </header>
      <div class="flex min-h-0 flex-1">
        <div
          class="min-h-0 w-full shrink-0 overflow-y-auto p-4 md:w-48 md:border-r md:border-line lg:w-56"
          :class="mobileContent ? 'hidden md:block' : 'block'"
        >
          <VersionRail
            :versions="project.versions"
            :snapshots="project.snapshots"
            :active-version="activeVersionKey"
            :active-snapshot="activeSnapshotId"
            @select-version="activateVersion($event, true)"
            @select-snapshot="activateSnapshot($event, true)"
          />
        </div>
        <div
          ref="contentPanel"
          class="min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface/35 p-4 sm:p-5"
          :class="mobileContent ? 'block' : 'hidden md:block'"
        >
          <button
            type="button"
            class="mb-3 text-xs text-accent md:hidden"
            @click="mobileContent = false"
          >
            ← 返回版本与快照
          </button>
          <RecordSnapshotForm
            v-if="formOpen"
            class="mb-4"
            :project="project"
            @recorded="onRecorded"
            @cancel="formOpen = false"
          />
          <div v-if="snapshotLoading" class="p-6 text-sm text-ink-soft">正在读取快照…</div>
          <EmptyState v-else-if="snapshotError" title="无法读取快照" :description="snapshotError"
            ><button
              v-if="activeSnapshotId"
              class="btn-quiet"
              type="button"
              @click="loadSnapshot(activeSnapshotId)"
            >
              重新加载
            </button></EmptyState
          >
          <VersionDetail v-else :project="project" :version="activeVersion" :snapshot="snapshot" />
        </div>
      </div>
    </template>
  </div>
</template>
