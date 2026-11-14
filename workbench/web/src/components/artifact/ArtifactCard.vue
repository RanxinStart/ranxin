<script setup lang="ts">
import { Code2, FileText, Image } from "@lucide/vue";
import { computed } from "vue";
import StatusTag from "@/components/base/StatusTag.vue";
import type { ArtifactView, DriftState } from "@/types/workbench";

const props = defineProps<{
  artifact: ArtifactView;
  drift?: DriftState;
}>();

defineEmits<{ open: [artifact: ArtifactView] }>();

const icon = computed(() => {
  if (props.artifact.kind === "html") return Code2;
  if (props.artifact.kind === "file") return FileText;
  return Image;
});

const actionLabel = computed(() => {
  if (props.artifact.kind === "html") return "打开页面";
  if (props.artifact.kind === "file") return "打开附件";
  return "原图";
});

const driftTag = computed(() => {
  if (props.drift === "missing") return { label: "文件缺失", tone: "bg-[#f0e2de] text-[#8d4b3a]" };
  if (props.drift === "changed") return { label: "内容已变", tone: "bg-[#f3e8d8] text-[#8a5a20]" };
  return null;
});
</script>

<template>
  <article
    class="group flex flex-col border border-line bg-white/55 transition-colors hover:border-ink/35"
  >
    <div class="relative aspect-[4/3] overflow-hidden bg-paper-deep/70">
      <button
        v-if="artifact.previewUrl"
        type="button"
        class="block h-full w-full cursor-zoom-in"
        :aria-label="`查看 ${artifact.title}`"
        @click="$emit('open', artifact)"
      >
        <img
          :src="artifact.previewUrl"
          :alt="artifact.title"
          loading="lazy"
          class="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-[1.015]"
        >
      </button>
      <div v-else class="flex h-full items-center justify-center">
        <component :is="icon" :size="34" :stroke-width="1.25" class="text-ink/30" />
      </div>
      <div class="absolute left-2 top-2 flex flex-wrap gap-1">
        <StatusTag :status="artifact.status" :pending="artifact.storage === 'pending'" small />
        <span
          v-if="driftTag"
          class="inline-flex items-center px-1.5 py-0.5 font-mono text-[9px] leading-none"
          :class="driftTag.tone"
        >
          {{ driftTag.label }}
        </span>
      </div>
    </div>
    <div class="flex flex-1 flex-col gap-1.5 p-3">
      <h4 class="font-serif text-sm leading-snug text-ink">{{ artifact.title }}</h4>
      <p v-if="artifact.note" class="line-clamp-2 text-[11px] leading-5 text-ink-soft">
        {{ artifact.note }}
      </p>
      <p v-if="artifact.versionConflict" class="font-mono text-[10px] text-ochre">
        目录与文件名版本标记不一致
      </p>
      <div class="mt-auto flex items-end justify-between gap-2 pt-2">
        <p
          class="min-w-0 flex-1 truncate font-mono text-[10px] text-ink-soft"
          :title="artifact.path"
        >
          {{ artifact.path }}
        </p>
        <a
          v-if="artifact.fileUrl"
          :href="artifact.fileUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="shrink-0 font-mono text-[10px] text-green underline decoration-green/30 underline-offset-2 hover:decoration-green"
        >
          {{ actionLabel }}
          ↗
        </a>
        <span v-else class="shrink-0 font-mono text-[10px] text-ink-soft">待落盘</span>
      </div>
    </div>
  </article>
</template>
