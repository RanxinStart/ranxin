<script setup lang="ts">
import { FileText, History, LayoutGrid, List, Search } from "@lucide/vue";
import { computed, nextTick, ref, watch } from "vue";
import ArtifactDetails from "@/components/artifact/ArtifactDetails.vue";
import ArtifactGrid from "@/components/artifact/ArtifactGrid.vue";
import BriefPanel from "@/components/project/BriefPanel.vue";
import { resourceGroups } from "@/components/project/projectResources";
import SearchSelect from "@/components/ui/SearchSelect.vue";
import { useArtifactPreview } from "@/composables/useArtifactPreview";
import { formatDateTime } from "@/lib/format";
import { STATUS_OPTIONS } from "@/lib/status";
import type {
  ArtifactStatus,
  ArtifactView,
  ProjectDetail,
  SnapshotDetail,
  VersionView,
} from "@/types/workbench";

const props = defineProps<{
  project: ProjectDetail;
  version: VersionView | null;
  snapshot: SnapshotDetail | null;
}>();
const mode = ref<"gallery" | "list" | "brief">(
  props.version || props.snapshot ? "gallery" : "brief",
);
const search = ref("");
const status = ref<"" | ArtifactStatus>("");
const selectedId = ref<string | null>(null);
const detail = ref<{ focusTitle: () => void } | null>(null);
const viewport = ref<HTMLElement>();
const previewError = ref("");
const openPreview = useArtifactPreview((message) => {
  previewError.value = message;
});
const heading = computed(() => props.snapshot?.title || props.version?.label || "未分版");
const artifacts = computed(
  () =>
    props.snapshot?.artifacts ??
    props.project.artifacts.filter((a) => a.versionKey === props.version?.key),
);
const groups = computed(() => resourceGroups(artifacts.value, search.value, status.value));
const filtered = computed(() => groups.value.flatMap((group) => group.items));
const selected = computed(
  () => filtered.value.find((a) => a.id === selectedId.value) ?? filtered.value[0],
);
watch(
  () => [props.project.id, props.version?.key, props.snapshot?.id],
  () => {
    selectedId.value = null;
    search.value = "";
    status.value = "";
    previewError.value = "";
  },
);
watch([mode, groups], () => viewport.value?.scrollTo(0, 0));
async function inspect(artifact: ArtifactView): Promise<void> {
  selectedId.value = artifact.id;
  mode.value = "list";
  await nextTick();
  detail.value?.focusTitle();
}
</script>

<template>
  <div class="@container/detail flex min-h-0 flex-1 flex-col">
    <header
      class="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-paper/45 px-3 py-1.5"
    >
      <h2
        class="flex min-w-0 flex-1 items-center gap-1.5 text-[13px] font-semibold @min-[560px]/detail:max-w-[40%]"
      >
        <History v-if="snapshot" :size="15" class="shrink-0 text-ochre" aria-label="历史快照" />
        <span class="truncate" :title="heading">{{ heading }}</span>
        <span class="shrink-0 text-xs font-normal tabular-nums text-ink-soft">
          {{
            filtered.length === artifacts.length
              ? artifacts.length
              : filtered.length + "/" + artifacts.length
          }}
          件
        </span>
      </h2>
      <fieldset class="segmented shrink-0">
        <legend class="sr-only">项目查看方式</legend>
        <button
          type="button"
          class="segment px-2 py-1"
          :aria-pressed="mode === 'gallery'"
          title="图览"
          aria-label="图览"
          @click="mode = 'gallery'"
        >
          <LayoutGrid :size="15" />
        </button>
        <button
          type="button"
          class="segment px-2 py-1"
          :aria-pressed="mode === 'list'"
          title="列表与详情"
          aria-label="列表"
          @click="mode = 'list'"
        >
          <List :size="16" />
        </button>
        <button
          type="button"
          class="segment flex items-center gap-1 px-2 py-1 text-xs"
          :aria-pressed="mode === 'brief'"
          :title="snapshot ? '快照说明' : '当前任务说明'"
          @click="mode = 'brief'"
        >
          <FileText :size="14" aria-hidden="true" />说明
        </button>
      </fieldset>
      <div
        v-if="artifacts.length && mode !== 'brief'"
        class="ml-auto flex w-full min-w-0 items-center gap-2 @min-[560px]/detail:w-auto @min-[560px]/detail:flex-1 @min-[560px]/detail:justify-end"
      >
        <label
          class="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-lg bg-paper-deep/75 px-2 text-ink-soft focus-within:ring-1 focus-within:ring-accent @min-[560px]/detail:max-w-60"
        >
          <Search :size="14" aria-hidden="true" class="shrink-0" />
          <input
            v-model="search"
            class="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none"
            type="search"
            aria-label="搜索当前资源"
            placeholder="搜索资源"
          >
        </label>
        <SearchSelect
          v-model="status"
          size="compact"
          aria-label="按资源状态筛选"
          class="shrink-0"
          :options="[{ value: '' as const, label: '全部状态' }, ...STATUS_OPTIONS]"
        />
      </div>
    </header>
    <div
      ref="viewport"
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 @min-[580px]/detail:p-4"
    >
      <div v-if="snapshot" class="mb-2 flex flex-wrap gap-x-2 gap-y-1 text-xs text-ink-soft">
        <time :datetime="snapshot.createdAt" class="text-ochre"
          >历史快照 · {{ formatDateTime(snapshot.createdAt) }}</time
        >
        <span v-if="snapshot.note" class="break-all">{{ snapshot.note }}</span>
        <span v-if="snapshot.drift.changed || snapshot.drift.missing" class="text-ochre">
          当前文件 {{ snapshot.drift.changed }} 件已变，{{ snapshot.drift.missing }}
          件缺失。可打开的链接指向当前文件。
        </span>
      </div>
      <p v-if="version?.conflict" class="mb-2 text-xs text-ochre">
        资源包含不同版本标记，可在资源详情核对路径。
      </p>
      <BriefPanel
        v-if="mode === 'brief'"
        :content="snapshot ? snapshot.brief.content : project.brief.content"
        :project-id="project.id"
        :historical="!!snapshot"
        :recorded-at="snapshot?.createdAt"
      />
      <template v-else>
        <p v-if="previewError" class="text-sm text-ochre" role="status">{{ previewError }}</p>
        <p
          v-if="!filtered.length"
          class="grid h-full place-items-center text-sm text-ink-soft"
          role="status"
        >
          {{ artifacts.length ? "没有符合条件的资源" : "这里还没有已登记资源" }}
        </p>
        <div
          v-else-if="mode === 'gallery'"
          class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] items-start gap-x-1.5 gap-y-5"
        >
          <section
            v-for="group in groups"
            :key="group.label"
            class="grid min-w-0 grid-cols-subgrid"
            :class="
              group.items.length === 1
                ? 'col-span-1'
                : group.items.length === 2
                  ? 'col-span-full @min-[380px]/detail:col-span-2'
                  : 'col-span-full'
            "
          >
            <h3
              class="col-span-full mb-1.5 flex items-baseline gap-2 px-1 text-xs font-semibold text-ink-soft"
            >
              {{ group.label
              }}<span class="text-[11px] font-normal tabular-nums">{{ group.items.length }}</span>
            </h3>
            <ArtifactGrid :artifacts="group.items" @open="openPreview" @inspect="inspect" />
          </section>
        </div>
        <div
          v-else
          class="grid items-start gap-3 @min-[540px]/detail:grid-cols-[minmax(10rem,30%)_minmax(0,1fr)]"
        >
          <nav
            class="min-w-0 max-h-44 overflow-y-auto @min-[540px]/detail:max-h-none"
            aria-label="资源列表"
          >
            <section v-for="group in groups" :key="group.label" class="mb-2">
              <h3 class="sticky top-0 bg-surface px-2 py-1.5 text-xs font-semibold text-ink-soft">
                {{ group.label }} · {{ group.items.length }}
              </h3>
              <button
                v-for="artifact in group.items"
                :key="artifact.id"
                type="button"
                class="block w-full rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-paper aria-pressed:bg-accent-soft aria-pressed:text-accent"
                :aria-pressed="selected?.id === artifact.id"
                :title="artifact.title"
                @click="selectedId = artifact.id"
              >
                <span class="block truncate">{{ artifact.title }}</span>
                <span class="block truncate text-[11px] text-ink-soft">{{ artifact.path }}</span>
              </button>
            </section>
          </nav>
          <ArtifactDetails
            v-if="selected"
            ref="detail"
            class="@min-[540px]/detail:sticky @min-[540px]/detail:top-0"
            :artifact="selected"
            :project-id="project.id"
            @open="openPreview"
          />
        </div>
      </template>
    </div>
  </div>
</template>
