<script setup lang="ts">
import { Check, Copy } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { message, skillDocument } from "@/api";
import SkillDetailAside from "@/components/skill/SkillDetailAside.vue";
import SkillDetailHeader from "@/components/skill/SkillDetailHeader.vue";
import SkillDetailMeta from "@/components/skill/SkillDetailMeta.vue";
import SkillDocument from "@/components/skill/SkillDocument.vue";
import { copyText } from "@/lib/clipboard";
import { parseMarkdown } from "@/lib/markdown";
import type { ReleaseDto, TagDto } from "@/types/skill";

const props = defineProps<{
  selected: string;
  versions: ReleaseDto[];
  tagOptions: TagDto[];
  publisher: boolean;
  canEditTags: boolean;
  busy: boolean;
  copiedKey: string;
  saveTags: (name: string, tags: string[]) => Promise<boolean>;
}>();
const emit = defineEmits<{
  activate: [release: ReleaseDto];
  archive: [name: string];
  close: [];
  copy: [release: ReleaseDto];
}>();

const chosenVersion = ref("");
const docData = ref<Awaited<ReturnType<typeof skillDocument>>>();
const docLoading = ref(false);
const error = ref("");
const showRaw = ref(false);
const copiedRaw = ref(false);
let triggerEl: HTMLElement | null = null;
let rawTimer: ReturnType<typeof setTimeout> | undefined;

const visibleRelease = computed(
  () =>
    props.versions.find((release) => release.version === chosenVersion.value) ??
    props.versions.find((release) => release.active) ??
    props.versions[0],
);
const headings = computed(() =>
  docData.value ? parseMarkdown(docData.value.document).headings : [],
);
const isCopied = computed(
  () =>
    !!visibleRelease.value &&
    props.copiedKey === `${visibleRelease.value.name}@${visibleRelease.value.version}`,
);

watch(
  () => props.selected,
  () => {
    chosenVersion.value = "";
  },
);

watch(
  () => [props.selected, visibleRelease.value?.version] as const,
  async ([name, version], _, cleanup) => {
    docData.value = undefined;
    error.value = "";
    if (!version) return;
    const request = new AbortController();
    cleanup(() => request.abort());
    docLoading.value = true;
    try {
      const response = await skillDocument(name, version, request.signal);
      if (!request.signal.aborted) docData.value = response;
    } catch (reason) {
      if (!request.signal.aborted) error.value = message(reason);
    } finally {
      if (!request.signal.aborted) docLoading.value = false;
    }
  },
  { immediate: true },
);

function onKeydown(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  if (window.document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
  emit("close");
}

useEventListener(window, "keydown", onKeydown);

onMounted(() => {
  triggerEl = window.document.activeElement as HTMLElement | null;
  window.document.body.style.overflow = "hidden";
  nextTick(() => {
    window.document.getElementById("skill-versions-title")?.focus({ preventScroll: true });
  });
});

onBeforeUnmount(() => {
  clearTimeout(rawTimer);
  window.document.body.style.overflow = "";
  triggerEl?.focus();
});

async function copyRaw() {
  if (!docData.value || !(await copyText(docData.value.document))) return;
  copiedRaw.value = true;
  clearTimeout(rawTimer);
  rawTimer = setTimeout(() => {
    copiedRaw.value = false;
  }, 1800);
}

async function navigateTo(id: string) {
  await nextTick();
  const element = window.document.getElementById(id);
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
}
</script>

<template>
  <div class="fixed inset-0 z-40">
    <button
      type="button"
      class="animate-overlay-in absolute inset-0 size-full bg-slate-950/35 backdrop-blur-[2px]"
      aria-label="点击空白处关闭技能详情"
      @click="emit('close')"
    />
    <aside
      id="skill-versions"
      class="animate-drawer-in absolute inset-y-0 right-0 flex w-full max-w-[960px] flex-col border-l border-line bg-canvas shadow-2xl sm:inset-y-3 sm:right-3 sm:rounded-2xl sm:border min-[2000px]:max-w-[1160px]"
      aria-labelledby="skill-versions-title"
    >
      <SkillDetailHeader
        :selected="selected"
        :versions="versions"
        :version="visibleRelease?.version ?? ''"
        :visible-release="visibleRelease"
        :publisher="publisher"
        :busy="busy"
        :is-copied="isCopied"
        @update:version="chosenVersion = $event"
        @close="emit('close')"
        @copy="emit('copy', $event)"
        @activate="emit('activate', $event)"
        @archive="emit('archive', $event)"
      />

      <div class="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-7">
        <SkillDetailMeta
          v-if="visibleRelease"
          :key="`${visibleRelease.name}@${visibleRelease.version}`"
          :release="visibleRelease"
          :tag-options="tagOptions"
          :can-edit-tags="canEditTags"
          :busy="busy"
          :save-tags="saveTags"
          @copy="emit('copy', $event)"
        />

        <section class="rounded-xl border border-line bg-surface p-5 sm:p-6" aria-label="技能说明">
          <div
            class="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3.5"
          >
            <div class="inline-flex rounded-lg bg-soft p-0.5 text-xs">
              <button
                type="button"
                class="rounded-md px-3 py-1.5 font-medium transition-colors"
                :class="!showRaw ? 'bg-surface text-ink shadow-sm' : 'text-muted'"
                :aria-pressed="!showRaw"
                @click="showRaw = false"
              >
                文档预览
              </button>
              <button
                type="button"
                class="rounded-md px-3 py-1.5 font-medium transition-colors"
                :class="showRaw ? 'bg-surface text-ink shadow-sm' : 'text-muted'"
                :aria-pressed="showRaw"
                @click="showRaw = true"
              >
                SKILL.md 原文
              </button>
            </div>
            <button
              v-if="docData"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs text-muted hover:bg-soft hover:text-ink"
              @click="copyRaw"
            >
              <Check v-if="copiedRaw" :size="13" class="text-good" />
              <Copy v-else :size="13" />
              {{ copiedRaw ? "已复制正文" : "复制正文" }}
            </button>
          </div>

          <p v-if="error" class="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad" role="alert">
            {{ error }}
          </p>
          <p v-else-if="docLoading" class="text-sm text-muted" role="status">正在读取技能说明…</p>
          <div v-else-if="docData" class="grid gap-7 lg:grid-cols-[minmax(0,1fr)_12rem]">
            <div
              v-if="showRaw"
              class="overflow-x-auto rounded-xl bg-canvas p-4 font-mono text-xs leading-6 whitespace-pre-wrap text-ink"
              v-text="docData.document"
            />
            <SkillDocument v-else :source="docData.document" />
            <SkillDetailAside
              :headings="headings"
              :resources="docData.resources"
              @navigate="navigateTo"
            />
          </div>
        </section>
      </div>
    </aside>
  </div>
</template>
