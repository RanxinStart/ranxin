<script setup lang="ts">
import { FileText, Layers3, LayoutGrid, List, Network, RefreshCw, Search } from "@lucide/vue";
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed, markRaw, nextTick, provide, ref, watch } from "vue";
import {
  applyCreativeRemoval,
  errorMessage,
  previewCreativeRemoval,
  revealArtifact,
  revealProjectDirectory,
} from "@/api";
import AppButton from "@/components/base/AppButton.vue";
import AppWorkspace from "@/components/desktop/AppWorkspace.vue";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useArtifactPreview } from "@/composables/useArtifactPreview";
import { useWindowView } from "@/composables/windowView";
import ServiceConfirmDialog from "@/popup/service/ServiceConfirmDialog.vue";
import type { ArtifactKind, ArtifactView, ProjectDetail } from "@/types/workbench";
import BriefPanel from "./BriefPanel.vue";
import {
  assetsInBranch,
  buildStudioModel,
  studioAssetFilter,
  studioKindLabels,
} from "./creativeProjectModel";
import StudioProjectOverview from "./StudioProjectOverview.vue";
import StudioProjectTopology from "./StudioProjectTopology.vue";
import StudioResourceCollection from "./StudioResourceCollection.vue";
import {
  requestStudioLocation,
  requestStudioRemoval,
  type StudioLocation,
  studioRemovalMode,
} from "./studioResourceManagement";

type Mode = "overview" | "graph" | "cards" | "list" | "brief";
const props = defineProps<{ project: ProjectDetail; refreshing?: boolean }>();
const emit = defineEmits<{ refresh: [] }>();
const viewId = useWindowView();
const model = computed(() => buildStudioModel(props.project));
const mode = ref<Mode>(model.value.viewStatus === "ready" ? "overview" : "list");
const scope = ref("");
const query = ref("");
const kind = ref<ArtifactKind | "">("");
const previewError = ref("");
const removalStatus = ref("");
const removing = ref(false);
const onlyMissing = ref(false);
const missingCount = computed(
  () => props.project.artifacts.filter((artifact) => artifact.fileState === "missing").length,
);
const graph = ref<InstanceType<typeof StudioProjectTopology>>();
const open = useArtifactPreview((message) => {
  previewError.value = message;
});
const scopeNodes = computed(() => model.value.root.children.filter((node) => !node.asset));
const root = computed(
  () => scopeNodes.value.find((node) => node.key === scope.value) ?? model.value.root,
);
const visible = computed(() =>
  root.value === model.value.root ? model.value.assets : assetsInBranch(root.value),
);
const filtered = computed(() =>
  studioAssetFilter(visible.value, query.value, kind.value).filter(
    ({ artifact }) => !onlyMissing.value || artifact.fileState === "missing",
  ),
);
const filtering = computed(() => Boolean(query.value.trim() || kind.value || onlyMissing.value));
const browsing = computed(() => mode.value !== "overview" && mode.value !== "brief");
const highlightKeys = computed(() => model.value.highlights.map((item) => item.key));
const scopeOptions = computed(() => [
  { value: "", label: "整个项目" },
  ...scopeNodes.value.map((node) => ({ value: node.key, label: node.title })),
]);
const modes = [
  { key: "overview", title: "概览", icon: Layers3 },
  { key: "graph", title: "拓扑图", icon: Network },
  { key: "cards", title: "卡片", icon: LayoutGrid },
  { key: "list", title: "列表", icon: List },
] as const;
const kindOptions: { value: ArtifactKind | ""; label: string }[] = [
  { value: "", label: "全部类型" },
  { value: "image", label: studioKindLabels.image },
  { value: "svg", label: studioKindLabels.svg },
  { value: "video", label: studioKindLabels.video },
  { value: "html", label: studioKindLabels.html },
  { value: "json", label: studioKindLabels.json },
  { value: "file", label: studioKindLabels.file },
];

watch(
  () => props.project.id,
  () => {
    mode.value = model.value.viewStatus === "ready" ? "overview" : "list";
    scope.value = "";
    query.value = "";
    kind.value = "";
    previewError.value = "";
    removalStatus.value = "";
    onlyMissing.value = false;
  },
);
watch([query, kind, onlyMissing], () => {
  if (filtering.value && !browsing.value) mode.value = "list";
});
function pickScope(key: string) {
  scope.value = key;
  if (!browsing.value) mode.value = "graph";
}
function openWork(key: string) {
  scope.value = key;
  mode.value = "graph";
}
function allResources(type: ArtifactKind | "" = "") {
  scope.value = "";
  query.value = "";
  onlyMissing.value = false;
  kind.value = type;
  mode.value = "list";
}
async function locate(key: string, entireProject = false) {
  if (entireProject) scope.value = "";
  mode.value = "graph";
  await nextTick();
  await graph.value?.locate(key);
}
function findMissing() {
  allResources();
  onlyMissing.value = true;
}

async function requestRemoval(artifact: ArtifactView) {
  const mode = studioRemovalMode(artifact);
  if (!mode || removing.value) return;
  removing.value = true;
  previewError.value = "";
  removalStatus.value = "";
  const projectId = props.project.id;
  try {
    const plan = await previewCreativeRemoval(projectId, artifact.id, mode);
    if (projectId !== props.project.id) return;
    const missing = plan.mode === "missing";
    const confirmText = missing ? "清理缺失登记" : "移至回收站";
    const historical = plan.historicalReferences ?? [];
    let confirmed: unknown;
    try {
      confirmed = await useFunctionComponent({
        viewId: viewId ?? "default",
        component: markRaw(ServiceConfirmDialog),
        props: {
          title: confirmText + "？",
          description: missing
            ? "文件已不在原位置。仅移除当前登记和展示引用，保留历史与快照。"
            : "文件将移至 Windows 回收站，并从当前清单、拓扑和版本分组移除。历史与快照保留。",
          lines: [
            plan.title,
            plan.path,
            ...(plan.selected ? ["此文件当前登记为已选用。"] : []),
            ...(historical.length
              ? [
                  "有历史资料引用此资源，删除后历史记录仍保留，但其中原路径可能无法打开。",
                  ...historical.slice(0, 8),
                  ...(historical.length > 8 ? [`另有 ${historical.length - 8} 项历史引用`] : []),
                ]
              : []),
          ],
          confirmText,
          tone: "danger",
        },
      });
    } catch {
      return;
    }
    if (confirmed !== true || projectId !== props.project.id) return;
    await applyCreativeRemoval(projectId, plan);
    if (projectId !== props.project.id) return;
    removalStatus.value = missing
      ? "已清理缺失资源的当前登记。"
      : "已移至回收站，并同步清理当前登记。";
    emit("refresh");
  } catch (error) {
    if (projectId === props.project.id) previewError.value = errorMessage(error);
  } finally {
    removing.value = false;
  }
}

provide(requestStudioRemoval, requestRemoval);
provide(requestStudioLocation, async (location: StudioLocation) => {
  const projectId = props.project.id;
  previewError.value = "";
  try {
    if ("artifactId" in location) await revealArtifact(projectId, location.artifactId);
    else await revealProjectDirectory(projectId, location.artifactIds);
  } catch (error) {
    if (projectId === props.project.id) previewError.value = errorMessage(error);
  }
});
</script>

<template>
  <AppWorkspace :label="project.title" :scroll="mode !== 'graph'">
    <template #toolbar>
      <div class="flex max-w-full min-w-0 shrink-0 items-center gap-1.5">
        <fieldset class="segmented min-w-0" aria-label="项目查看方式">
          <AppButton
            v-for="item in modes"
            :key="item.key"
            variant="segment"
            size="sm"
            class="whitespace-nowrap gap-1.5 !px-2"
            :aria-pressed="mode === item.key"
            :data-studio-mode="item.key"
            @click="mode = item.key"
          >
            <component :is="item.icon" :size="14" aria-hidden="true" />{{ item.title }}
          </AppButton>
        </fieldset>
        <AppButton
          size="sm"
          variant="ghost"
          icon-label="项目说明"
          :aria-pressed="mode === 'brief'"
          @click="mode = 'brief'"
          ><FileText :size="14" aria-hidden="true" /></AppButton
        >
      </div>
      <SearchSelect
        v-if="browsing && scopeNodes.length"
        :model-value="scope"
        :options="scopeOptions"
        class="max-w-[min(40cqw,15rem)] shrink-0"
        aria-label="资源范围"
        size="compact"
        appearance="project"
        @change="pickScope"
      />
      <div class="ml-auto flex min-w-0 flex-[1_1_15rem] items-center justify-end gap-1.5">
        <label
          class="flex h-8 min-w-0 max-w-72 flex-1 items-center gap-1.5 rounded-lg border border-line bg-surface px-2 focus-within:border-accent"
        >
          <Search :size="14" aria-hidden="true" class="shrink-0 text-ink-soft" />
          <input
            v-model="query"
            type="search"
            aria-label="搜索创作资源"
            placeholder="搜索名称、文件或目录"
            class="h-7 min-w-0 flex-1 bg-transparent text-xs outline-none"
          >
        </label>
        <SearchSelect v-model="kind" :options="kindOptions" aria-label="资源类型" size="compact" />
        <AppButton
          size="sm"
          variant="ghost"
          icon-label="刷新资源"
          :busy="refreshing"
          @click="emit('refresh')"
          ><RefreshCw :size="14" aria-hidden="true" /></AppButton
        >
      </div>
    </template>

    <div
      class="flex min-w-0 flex-col"
      :class="mode === 'graph' ? 'h-full min-h-0' : mode === 'overview' ? 'min-h-full' : ''"
      data-studio-workspace
    >
      <p
        v-if="previewError"
        role="alert"
        class="shrink-0 border-b border-line px-3 py-2 text-xs text-ochre"
      >
        {{ previewError }}
      </p>
      <p
        v-if="model.viewStatus === 'invalid'"
        role="status"
        class="shrink-0 border-b border-line px-3 py-2 text-xs text-ochre"
      >
        展示配置暂不可用，正在按登记的文件名和目录浏览。
      </p>
      <div
        v-if="missingCount || onlyMissing || removalStatus"
        class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-1.5 text-xs"
        role="status"
      >
        <span v-if="removalStatus" class="text-accent">{{ removalStatus }}</span>
        <span v-if="missingCount" class="text-ochre"
          >{{ missingCount }} 件文件缺失，登记未自动清理。</span
        >
        <AppButton
          v-if="missingCount && !onlyMissing"
          size="sm"
          variant="ghost"
          @click="findMissing"
          >查看缺失资源</AppButton
        >
        <AppButton v-if="onlyMissing" size="sm" variant="ghost" @click="onlyMissing = false"
          >显示全部资源</AppButton
        >
      </div>
      <StudioProjectOverview
        v-if="mode === 'overview'"
        :model="model"
        :project-id="project.id"
        @locate="(key) => locate(key, true)"
        @work="openWork"
        @list="allResources()"
        @filter="allResources"
        @open="open"
        @brief="mode = 'brief'"
      />
      <BriefPanel
        v-else-if="mode === 'brief'"
        class="p-3"
        :project-id="project.id"
        :content="project.brief.content"
        :historical="false"
      />
      <template v-else-if="mode === 'graph'">
        <section
          v-if="filtering"
          class="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-line px-2 py-1.5"
          aria-label="拓扑外部定位结果"
        >
          <p class="shrink-0 text-[11px] text-ink-soft">{{ filtered.length }} 项匹配</p>
          <AppButton
            v-for="entry in filtered"
            :key="entry.key"
            size="sm"
            :title="entry.artifact.path"
            class="max-w-48 shrink-0"
            @click="locate(entry.key)"
            ><span class="truncate">{{ entry.title }}</span></AppButton
          >
        </section>
        <StudioProjectTopology
          ref="graph"
          :root="root"
          :project-id="project.id"
          :context="`${project.id}:${scope}`"
          :relations="model.relations"
          :highlights="highlightKeys"
          @open="open"
        />
      </template>
      <StudioResourceCollection
        v-else
        :project-id="project.id"
        :assets="filtered"
        :cards="mode === 'cards'"
        :filtered="filtering"
        @locate="locate"
        @open="open"
      />
    </div>
  </AppWorkspace>
</template>
