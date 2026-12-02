<script setup lang="ts">
import { Braces, Code2, FileText, Image } from "@lucide/vue";
import { computed } from "vue";
import StatusTag from "@/components/base/StatusTag.vue";
import { canPreviewArtifact } from "@/lib/artifact-preview";
import type { ArtifactView, DriftState } from "@/types/workbench";

const props = defineProps<{
  artifact: ArtifactView;
  drift?: DriftState;
}>();

defineEmits<{
  open: [artifact: ArtifactView, trigger: EventTarget | null];
  inspect: [artifact: ArtifactView];
}>();

const icon = computed(() => {
  if (props.artifact.kind === "html") return Code2;
  if (props.artifact.kind === "json") return Braces;
  if (props.artifact.kind === "file") return FileText;
  return Image;
});

const actionLabel = computed(() => {
  if (props.artifact.kind === "html") return "打开页面";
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
    class="panel group flex min-w-0 flex-col overflow-hidden transition-colors hover:border-accent/30"
  >
    <div
      v-if="artifact.previewUrl && drift !== 'missing'"
      class="relative aspect-[4/3] overflow-hidden bg-paper-deep/70"
    >
      <button
        type="button"
        class="block h-full w-full cursor-zoom-in"
        :aria-label="`查看 ${artifact.title}`"
        @click="$emit('open', artifact, $event.currentTarget)"
      >
        <img
          :src="artifact.previewUrl"
          :alt="artifact.title"
          loading="lazy"
          class="h-full w-full object-contain p-2 transition-transform duration-500 group-hover:scale-[1.015]"
        >
      </button>
    </div>
    <div class="flex flex-1 flex-col gap-2 p-3">
      <div class="flex items-start gap-2">
        <component
          v-if="!artifact.previewUrl || drift === 'missing'"
          :is="icon"
          :size="16"
          class="mt-0.5 shrink-0 text-accent"
          aria-hidden="true"
        />
        <h4 class="min-w-0 flex-1 break-words text-sm leading-snug text-ink">
          <button
            type="button"
            class="text-left hover:text-accent hover:underline"
            @click="$emit('inspect', artifact)"
          >
            {{ artifact.title }}
          </button>
        </h4>
      </div>
      <div class="flex flex-wrap gap-1.5">
        <StatusTag :status="artifact.status" :pending="artifact.storage === 'pending'" small />
        <span
          v-if="driftTag"
          class="inline-flex items-center px-1.5 py-0.5 font-mono text-[9px] leading-none"
          :class="driftTag.tone"
        >
          {{ driftTag.label }}
        </span>
      </div>
      <p v-if="artifact.note" class="line-clamp-2 text-[11px] leading-5 text-ink-soft">
        {{ artifact.note }}
      </p>
      <p v-if="artifact.versionConflict" class="font-mono text-[10px] text-ochre">版本标记冲突</p>
      <div class="mt-auto flex items-end justify-between gap-2 pt-2">
        <p
          class="min-w-0 flex-1 truncate font-mono text-[10px] text-ink-soft"
          :title="artifact.path"
        >
          {{ artifact.path }}
        </p>
        <button
          v-if="
            canPreviewArtifact(artifact) &&
            (artifact.kind === 'json' || artifact.kind === 'svg') &&
            drift !== 'missing'
          "
          type="button"
          class="shrink-0 text-xs font-medium text-accent hover:underline"
          @click="$emit('open', artifact, $event.currentTarget)"
        >
          {{ artifact.kind === "json" ? "预览 JSON" : "预览 SVG" }}
        </button>
        <a
          v-else-if="
            artifact.fileUrl &&
            (artifact.kind === 'html' || artifact.kind === 'image') &&
            drift !== 'missing'
          "
          :href="artifact.fileUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="shrink-0 font-mono text-[10px] text-accent underline decoration-accent/30 underline-offset-2 hover:decoration-accent"
        >
          {{ actionLabel }}
          ↗
        </a>
        <button
          v-else
          type="button"
          class="shrink-0 text-xs text-accent hover:underline"
          :aria-label="`查看 ${artifact.title} 的详情`"
          @click="$emit('inspect', artifact)"
        >
          详情
        </button>
      </div>
    </div>
  </article>
</template>
