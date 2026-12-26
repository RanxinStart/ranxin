<script setup lang="ts">
import { FolderOpen, PanelLeft } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { errorMessage, fetchProject, fetchSnapshot } from "@/api";
import EmptyState from "@/components/base/EmptyState.vue";
import StatusTag from "@/components/base/StatusTag.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import StudioProjectWorkspace from "@/components/project/StudioProjectWorkspace.vue";
import VersionDetail from "@/components/project/VersionDetail.vue";
import VersionRail from "@/components/project/VersionRail.vue";
import { useStudioTitles } from "@/composables/useStudioTitles";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { formatDateTime } from "@/lib/format";
import { renderPrompt } from "@/lib/promptTemplates";
import type { ProjectDetail, SnapshotDetail, VersionView } from "@/types/workbench";

const requestWindow = useWindowCommands();
const route = useRoute();
const router = useRouter();
const titles = useStudioTitles();

const id = computed(() => String(route.params.id ?? ""));
const project = ref<ProjectDetail | null>(null);
const snapshot = ref<SnapshotDetail | null>(null);
const activeVersionKey = ref<string | null>(null);
const activeSnapshotId = ref<string | null>(null);
const loading = ref(true);
const error = ref("");
const snapshotError = ref("");
const snapshotLoading = ref(false);

const historyOpen = ref(false);
const refreshing = ref(false);
const refreshError = ref("");

let requestToken = 0;
let projectRequestToken = 0;

const invalidLink = computed(() => {
  if (!project.value) return false;
  if (route.query.snapshot)
    return !project.value.snapshots.some((s) => s.id === route.query.snapshot);
  return (
    Boolean(route.query.version) &&
    !project.value.versions.some((v) => v.key === route.query.version)
  );
});
const activeVersion = computed<VersionView | null>(
  () => project.value?.versions.find((version) => version.key === activeVersionKey.value) ?? null,
);

function activateVersion(key: string | null, syncQuery: boolean): void {
  activeVersionKey.value = key;
  activeSnapshotId.value = null;
  snapshot.value = null;
  snapshotError.value = "";
  requestToken += 1;
  snapshotLoading.value = false;
  if (syncQuery) {
    historyOpen.value = false;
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
    historyOpen.value = false;
    void router.push({ query: { snapshot: snapshotId } });
  }
  void loadSnapshot(snapshotId);
}

function applyRouteQuery(data: ProjectDetail): void {
  const queryVersion = typeof route.query.version === "string" ? route.query.version : null;
  const querySnapshot = typeof route.query.snapshot === "string" ? route.query.snapshot : null;
  if (querySnapshot && data.snapshots.some((entry) => entry.id === querySnapshot)) {
    if (activeSnapshotId.value !== querySnapshot) activateSnapshot(querySnapshot, false);
    historyOpen.value = false;
    return;
  }
  const matchedVersion = data.versions.find((entry) => entry.key === queryVersion);
  const key = matchedVersion?.key ?? null;
  if (activeSnapshotId.value || activeVersionKey.value !== key) {
    activateVersion(key, false);
  }
  historyOpen.value = false;
}

async function load(): Promise<void> {
  const projectId = id.value;
  const token = ++projectRequestToken;
  loading.value = true;
  refreshing.value = false;
  refreshError.value = "";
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
    titles?.remember(projectId, data.title);
    applyRouteQuery(data);
  } catch (caught) {
    if (token === projectRequestToken) error.value = errorMessage(caught);
  } finally {
    if (token === projectRequestToken) loading.value = false;
  }
}

async function refreshResources() {
  const current = id.value;
  if (refreshing.value || !project.value || loading.value) return;
  const token = ++projectRequestToken;
  refreshing.value = true;
  refreshError.value = "";
  try {
    const data = await fetchProject(current);
    if (token !== projectRequestToken) return;
    project.value = data;
    titles?.remember(current, data.title);
    applyRouteQuery(data);
  } catch (caught) {
    if (token === projectRequestToken) refreshError.value = errorMessage(caught);
  } finally {
    if (token === projectRequestToken) refreshing.value = false;
  }
}

watch(
  id,
  () => {
    historyOpen.value = false;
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
</script>

<template>
  <div data-studio-project class="@container/project flex h-full min-h-0 flex-col bg-surface">
    <div v-if="loading" class="m-auto text-sm text-ink-soft">正在打开项目…</div>
    <EmptyState
      v-else-if="error || !project"
      class="m-auto"
      title="无法打开项目"
      :description="error || '项目不存在'"
      ><button class="btn-quiet" type="button" @click="load">重新加载</button></EmptyState
    >
    <template v-else>
      <h1 class="sr-only">{{ project.title }}</h1>
      <p
        v-if="refreshError"
        class="border-b border-line px-3 py-1.5 text-xs text-ochre"
        role="alert"
      >
        刷新资源失败，正在显示上次结果：{{ refreshError }}
      </p>
      <p
        v-if="invalidLink"
        class="border-b border-line px-3 py-1.5 text-xs text-ochre"
        role="alert"
      >
        链接中的版本或快照不存在，请从列表重新选择。
      </p>
      <div class="flex min-h-0 flex-1">
        <aside
          v-if="historyOpen"
          class="flex min-h-0 w-full shrink-0 flex-col overflow-y-auto bg-paper/85 @min-[640px]/project:w-56 @min-[640px]/project:border-r @min-[640px]/project:border-line @min-[960px]/project:w-64"
        >
          <VersionRail
            :artifacts="project.artifacts"
            :versions="project.versions"
            :snapshots="project.snapshots"
            :active-version="activeVersionKey"
            :active-snapshot="activeSnapshotId"
            @select-version="activateVersion($event, true)"
            @select-snapshot="activateSnapshot($event, true)"
          />
          <div class="mt-auto p-2">
            <CopyInstruction
              class="[&_button]:w-full [&_button]:justify-center [&_button]:border-transparent [&_button]:bg-transparent [&_button]:py-1.5 [&_button]:text-xs [&_button:hover]:bg-accent-soft"
              label="复制快照指令"
              :include-desktop-endpoint="false"
              :instruction="renderPrompt('studio-snapshot', { 任务ID: JSON.stringify(project.id) })"
            />
          </div>
        </aside>
        <div
          class="min-h-0 min-w-0 flex-1 flex-col"
          :class="historyOpen ? 'hidden @min-[640px]/project:flex' : 'flex'"
        >
          <div v-if="snapshotLoading" class="m-auto text-sm text-ink-soft">正在读取快照…</div>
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
          <VersionDetail
            v-else-if="activeVersion || snapshot"
            :project="project"
            :version="activeVersion"
            :snapshot="snapshot"
            :history-open="historyOpen"
            @toggle-history="historyOpen = !historyOpen"
            @select-version="activateVersion($event, true)"
          />
          <StudioProjectWorkspace
            v-else
            :project="project"
            :refreshing="refreshing"
            @refresh="refreshResources"
          />
        </div>
      </div>
    </template>
    <footer
      class="flex shrink-0 items-center gap-2 border-t border-line bg-paper/80 px-2 py-1 text-[11px] text-ink-soft"
    >
      <button
        type="button"
        data-open-studio
        class="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-accent hover:bg-accent-soft"
        title="打开创作空间文件夹"
        @click="requestWindow({ type: 'open', target: '/studio' })"
      >
        <FolderOpen :size="14" aria-hidden="true" />创作空间
      </button>
      <template v-if="project">
        <button
          type="button"
          class="flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-accent hover:bg-accent-soft"
          :aria-expanded="historyOpen"
          @click="historyOpen = !historyOpen"
        >
          <PanelLeft :size="14" aria-hidden="true" />{{ historyOpen ? "收起历史" : "版本与快照" }}
        </button>
        <StatusTag class="ml-auto" :status="project.status" />
        <span class="truncate">{{ project.artifacts.length }} 件资源</span>
        <time class="hidden @min-[520px]/project:block" :datetime="project.updatedAt">
          更新于 {{ formatDateTime(project.updatedAt) }}
        </time>
      </template>
    </footer>
  </div>
</template>
