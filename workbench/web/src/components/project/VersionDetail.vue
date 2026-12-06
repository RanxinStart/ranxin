<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import ArtifactDetails from "@/components/artifact/ArtifactDetails.vue";
import ArtifactGrid from "@/components/artifact/ArtifactGrid.vue";
import BriefPanel from "@/components/project/BriefPanel.vue";
import { useArtifactPreview } from "@/composables/useArtifactPreview";
import { formatDateTime } from "@/lib/format";
import { STATUS_OPTIONS } from "@/lib/status";
import type {
  ArtifactStatus,
  ArtifactView,
  DriftState,
  ProjectDetail,
  SnapshotDetail,
  VersionView,
} from "@/types/workbench";

const props = defineProps<{
  project: ProjectDetail;
  version: VersionView | null;
  snapshot: SnapshotDetail | null;
}>();
const tab = ref<"artifacts" | "brief">(props.version || props.snapshot ? "artifacts" : "brief");
const mode = ref<"gallery" | "list">("gallery");
const search = ref("");
const status = ref<"" | ArtifactStatus>("");
const selectedId = ref<string | null>(null);
const detail = ref<{ focusTitle: () => void } | null>(null);
const previewError = ref("");
const openPreview = useArtifactPreview((message) => {
  previewError.value = message;
});
type DisplayArtifact = ArtifactView & { drift?: DriftState };

const artifacts = computed<DisplayArtifact[]>(
  () =>
    props.snapshot?.artifacts ??
    props.project.artifacts.filter((a) => a.versionKey === props.version?.key),
);
const filtered = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return artifacts.value.filter(
    (a) =>
      (!status.value || a.status === status.value) &&
      (!keyword || `${a.title} ${a.path} ${a.note}`.toLowerCase().includes(keyword)),
  );
});
const groups = computed(() => {
  const images: DisplayArtifact[] = [];
  const pages: DisplayArtifact[] = [];
  const support: DisplayArtifact[] = [];
  const attachments: DisplayArtifact[] = [];
  for (const artifact of filtered.value) {
    if (artifact.path.startsWith("html/")) {
      (artifact.kind === "html" ? pages : support).push(artifact);
    } else if (
      artifact.path.startsWith("images/") &&
      (artifact.kind === "image" || artifact.kind === "svg")
    ) {
      images.push(artifact);
    } else {
      attachments.push(artifact);
    }
  }
  return [
    { label: "图片", items: images },
    { label: "HTML 页面", items: pages },
    { label: "页面配套文件", items: support },
    { label: "附件", items: attachments },
  ].filter((group) => group.items.length);
});
const selected = computed(
  () => filtered.value.find((a) => a.id === selectedId.value) ?? groups.value[0]?.items[0] ?? null,
);
const selectedDrift = computed(() => selected.value?.drift);
watch(
  () => [props.project.id, props.version?.key, props.snapshot?.id],
  () => {
    selectedId.value = null;
    search.value = "";
    status.value = "";
    previewError.value = "";
  },
);
async function inspect(artifact: ArtifactView): Promise<void> {
  selectedId.value = artifact.id;
  mode.value = "list";
  await nextTick();
  detail.value?.focusTitle();
}
</script>

<template>
  <div class="space-y-4">
    <header class="border-b border-line pb-3">
      <p class="text-xs" :class="snapshot ? 'text-ochre' : 'text-accent'">
        <template v-if="snapshot"
          >历史快照 ·
          <time :datetime="snapshot.createdAt">{{
            formatDateTime(snapshot.createdAt)
          }}</time></template
        >
        <template v-else>命名版本</template>
      </p>
      <div class="mt-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="min-w-0 break-words text-2xl font-semibold tracking-tight">
          {{ snapshot ? snapshot.title : (version?.label ?? "暂无版本") }}
        </h2>
        <span class="text-xs text-ink-soft">{{ artifacts.length }} 件资源</span>
      </div>
      <p v-if="snapshot?.note" class="mt-1 text-sm text-ink-soft">{{ snapshot.note }}</p>
      <p v-if="version?.conflict" class="mt-1 text-xs text-ochre">
        资源包含不同版本标记，可在资源详情核对路径。
      </p>
      <p
        v-if="snapshot && (snapshot.drift.changed || snapshot.drift.missing)"
        class="mt-1 text-xs text-ochre"
      >
        当前文件 {{ snapshot.drift.changed }} 件已变，{{
          snapshot.drift.missing
        }} 件缺失。可打开的链接指向当前文件。
      </p>
      <p v-else-if="!snapshot" class="mt-1 text-xs text-ink-soft">
        版本按项目的归组规则展示，说明为当前内容；快照才固定当时内容。
      </p>
    </header>
    <fieldset class="segmented">
      <legend class="sr-only">内容类型</legend>
      <button
        type="button"
        :aria-pressed="tab === 'artifacts'"
        class="segment"
        @click="tab = 'artifacts'"
      >
        资源 {{ artifacts.length }}
      </button>
      <button type="button" :aria-pressed="tab === 'brief'" class="segment" @click="tab = 'brief'">
        {{ snapshot ? "快照说明" : "任务说明" }}
      </button>
    </fieldset>
    <BriefPanel
      v-if="tab === 'brief'"
      :content="snapshot ? snapshot.brief.content : project.brief.content"
      :project-id="project.id"
      :historical="!!snapshot"
      :recorded-at="snapshot?.createdAt"
    />
    <template v-else>
      <div v-if="artifacts.length" class="flex flex-wrap gap-2">
        <label class="min-w-32 flex-1"
          ><span class="sr-only">搜索当前资源</span>
          <input v-model="search" class="field" type="search" placeholder="搜索资源"></label
        ><label
          ><span class="sr-only">按资源状态筛选</span
          ><select v-model="status" class="field">
            <option value="">全部状态</option>
            <option v-for="option in STATUS_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select></label
        >
        <fieldset class="segmented">
          <legend class="sr-only">资源展示方式</legend>
          <button
            type="button"
            class="segment"
            :aria-pressed="mode === 'gallery'"
            @click="mode = 'gallery'"
          >
            图览
          </button>
          <button
            type="button"
            class="segment"
            :aria-pressed="mode === 'list'"
            @click="mode = 'list'"
          >
            列表
          </button>
        </fieldset>
      </div>
      <p v-if="previewError" class="text-sm text-ochre" role="status">{{ previewError }}</p>
      <p v-if="!filtered.length" class="panel p-5 text-sm text-ink-soft" role="status">
        {{ artifacts.length ? "没有符合条件的资源" : "这里还没有已登记资源" }}
      </p>
      <div v-else-if="mode === 'gallery'" class="space-y-6">
        <section v-for="group in groups" :key="group.label">
          <div class="mb-2 flex items-baseline gap-2">
            <h3 class="text-base font-semibold">{{ group.label }}</h3>
            <span class="text-xs text-ink-soft">{{ group.items.length }} 件</span>
          </div>
          <ArtifactGrid :artifacts="group.items" @open="openPreview" @inspect="inspect" />
        </section>
      </div>
      <div v-else class="grid items-start gap-4 lg:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
        <nav class="panel max-h-[40vh] overflow-y-auto" aria-label="资源列表">
          <section v-for="group in groups" :key="group.label">
            <h3
              class="sticky top-0 border-b border-line bg-paper-deep px-3 py-1.5 text-xs font-medium"
            >
              {{ group.label }} · {{ group.items.length }}
            </h3>
            <button
              v-for="artifact in group.items"
              :key="artifact.id"
              type="button"
              class="block w-full border-b border-line px-3 py-2 text-left text-sm hover:bg-accent-soft"
              :class="selected?.id === artifact.id ? 'bg-accent-soft text-accent' : ''"
              :aria-pressed="selected?.id === artifact.id"
              @click="selectedId = artifact.id"
            >
              <span class="block truncate">{{ artifact.title }}</span>
              <span class="block truncate text-xs text-ink-soft">{{ artifact.path }}</span>
            </button>
          </section>
        </nav>
        <ArtifactDetails
          v-if="selected"
          ref="detail"
          :artifact="selected"
          :project-id="project.id"
          :drift="selectedDrift"
          @open="openPreview"
        />
      </div>
    </template>
  </div>
</template>
