<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { errorMessage, revealArtifact } from "@/api";
import ArtifactLightbox from "@/components/artifact/ArtifactLightbox.vue";
import StatusTag from "@/components/base/StatusTag.vue";
import BriefPanel from "@/components/project/BriefPanel.vue";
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
const tab = ref<"artifacts" | "brief">("artifacts");
const search = ref("");
const status = ref<"" | ArtifactStatus>("");
const selectedId = ref<string | null>(null);
const revealMessage = ref("");
const revealing = ref(false);
const lightbox = ref<{ open: (artifact: ArtifactView) => void } | null>(null);
const artifacts = computed<ArtifactView[]>(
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
const selected = computed(
  () => filtered.value.find((a) => a.id === selectedId.value) ?? filtered.value[0] ?? null,
);
watch(
  () => [props.project.id, props.version?.key, props.snapshot?.id],
  () => {
    selectedId.value = null;
    search.value = "";
    status.value = "";
  },
);
watch(selected, () => {
  revealMessage.value = "";
});
async function revealFile(artifact: ArtifactView): Promise<void> {
  if (revealing.value) return;
  revealing.value = true;
  revealMessage.value = "";
  try {
    await revealArtifact(props.project.id, artifact.id);
    if (selected.value?.id === artifact.id) revealMessage.value = "已请求资源管理器定位文件";
  } catch (error) {
    if (selected.value?.id === artifact.id) revealMessage.value = errorMessage(error);
  } finally {
    revealing.value = false;
  }
}
function driftOf(artifact: ArtifactView): string {
  if (!("drift" in artifact)) return "";
  if (artifact.drift === "changed") return "当前文件内容已变";
  if (artifact.drift === "missing") return "当前文件缺失";
  return "";
}
</script>

<template>
  <div class="space-y-3">
    <header class="border-b border-line pb-3">
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h2 class="font-serif text-xl">
          {{ snapshot ? snapshot.title : (version?.label ?? "暂无版本") }}
        </h2>
        <span class="text-xs text-ink-soft"
          >{{ snapshot ? "历史快照" : "命名版本" }}
          · {{ artifacts.length }} 件资源</span
        >
      </div>
      <p v-if="snapshot?.note" class="mt-1 text-sm text-ink-soft">{{ snapshot.note }}</p>
      <p v-if="version?.conflict" class="mt-1 text-xs text-ochre">
        目录与文件名版本不一致，已按目录归组。
      </p>
      <p
        v-if="snapshot && (snapshot.drift.changed || snapshot.drift.missing)"
        class="mt-1 text-xs text-ochre"
      >
        当前文件 {{ snapshot.drift.changed }} 件已变，{{
          snapshot.drift.missing
        }} 件缺失；链接指向当前文件。
      </p>
      <p v-else-if="!snapshot" class="mt-1 text-xs text-ink-soft">
        版本按命名归组，说明为当前内容；快照才固定当时内容。
      </p>
    </header>
    <div class="flex gap-4 border-b border-line" role="tablist" aria-label="内容类型">
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'artifacts'"
        class="border-b-2 px-1 pb-2 text-sm"
        :class="
          tab === 'artifacts' ? 'border-green text-green' : 'border-transparent text-ink-soft'
        "
        @click="tab = 'artifacts'"
      >
        资源 {{ artifacts.length }}
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="tab === 'brief'"
        class="border-b-2 px-1 pb-2 text-sm"
        :class="tab === 'brief' ? 'border-green text-green' : 'border-transparent text-ink-soft'"
        @click="tab = 'brief'"
      >
        任务说明
      </button>
    </div>
    <BriefPanel
      v-if="tab === 'brief'"
      :content="snapshot ? snapshot.brief.content : project.brief.content"
      :project-id="project.id"
      :historical="!!snapshot"
      :recorded-at="snapshot?.createdAt"
    />
    <template v-else>
      <div class="flex flex-wrap gap-2">
        <label class="min-w-32 flex-1"
          ><span class="sr-only">搜索当前版本资源</span>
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
      </div>
      <div class="grid gap-4 lg:grid-cols-[minmax(10rem,14rem)_minmax(0,1fr)]">
        <nav class="max-h-[45vh] overflow-y-auto border border-line" aria-label="资源列表">
          <button
            v-for="artifact in filtered"
            :key="artifact.id"
            type="button"
            class="block w-full border-b border-line px-3 py-2 text-left text-sm last:border-0 hover:bg-green-soft"
            :class="selected?.id === artifact.id ? 'bg-green-soft text-green' : ''"
            :aria-pressed="selected?.id === artifact.id"
            @click="selectedId = artifact.id"
          >
            <span class="block truncate">{{ artifact.title }}</span
            ><span class="block truncate text-xs text-ink-soft">{{ artifact.path }}</span>
          </button>
          <p v-if="!filtered.length" class="p-3 text-sm text-ink-soft">没有符合条件的资源</p>
        </nav>
        <article v-if="selected" class="min-w-0 border border-line bg-white/50 p-4">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="font-serif text-lg">{{ selected.title }}</h3>
            <StatusTag :status="selected.status" :pending="selected.storage === 'pending'" small />
          </div>
          <p class="mt-1 break-all text-xs text-ink-soft">{{ selected.path }}</p>
          <p v-if="selected.note" class="mt-3 whitespace-pre-wrap text-sm">{{ selected.note }}</p>
          <p v-if="driftOf(selected)" class="mt-2 text-xs text-ochre">{{ driftOf(selected) }}</p>
          <p v-if="selected.versionConflict" class="mt-2 text-xs text-ochre">
            目录与文件名版本标记不一致
          </p>
          <button
            v-if="selected.previewUrl"
            type="button"
            class="mt-3 block max-h-64 w-full overflow-hidden bg-paper-deep/60"
            :aria-label="`查看 ${selected.title}`"
            @click="lightbox?.open(selected)"
          >
            <img
              :src="selected.previewUrl"
              :alt="selected.title"
              class="mx-auto max-h-64 object-contain"
              loading="lazy"
            >
          </button>
          <div v-if="selected.fileUrl && selected.kind === 'file'" class="mt-3">
            <button
              type="button"
              class="text-left text-sm text-green underline"
              :title="`在文件管理器中显示 ${selected.path.split('/').pop()}`"
              :disabled="revealing"
              @click="revealFile(selected)"
            >
              {{ selected.path.split("/").pop() }}
            </button>
            <span class="ml-2 text-xs text-ink-soft">{{
              revealing ? "正在请求…" : "在服务所在电脑打开文件位置"
            }}</span>
            <p v-if="revealMessage" class="mt-1 text-xs text-ink-soft" role="status">
              {{ revealMessage }}
            </p>
          </div>
          <a
            v-else-if="selected.fileUrl"
            :href="selected.fileUrl"
            target="_blank"
            rel="noopener noreferrer"
            class="mt-3 inline-block text-sm text-green underline"
            >{{
              selected.kind === "html" ? "打开页面" : "打开原图"
            }}</a
          >
          <p v-else class="mt-3 text-xs text-ink-soft">待落盘，暂无文件</p>
        </article>
      </div>
      <ArtifactLightbox ref="lightbox" />
    </template>
  </div>
</template>
