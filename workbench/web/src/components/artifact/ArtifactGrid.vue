<script setup lang="ts">
import { computed, ref } from "vue";
import ArtifactCard from "@/components/artifact/ArtifactCard.vue";
import ArtifactLightbox from "@/components/artifact/ArtifactLightbox.vue";
import type { ArtifactView, DriftState } from "@/types/workbench";

const props = defineProps<{
  artifacts: ArtifactView[];
  emptyDescription?: string;
}>();

const lightbox = ref<{ open: (artifact: ArtifactView) => void } | null>(null);

const GROUPS = [
  { key: "images", label: "图片", code: "IMG" },
  { key: "html", label: "HTML 页面", code: "HTML" },
  { key: "attachments", label: "附件", code: "ATT" },
];

const grouped = computed(() =>
  GROUPS.map((group) => ({
    ...group,
    items: props.artifacts
      .filter((artifact) => artifact.path.startsWith(group.key + "/"))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  })).filter((group) => group.items.length > 0),
);

function driftOf(artifact: ArtifactView): DriftState | undefined {
  return "drift" in artifact ? (artifact as ArtifactView & { drift: DriftState }).drift : undefined;
}

function open(artifact: ArtifactView): void {
  lightbox.value?.open(artifact);
}
</script>

<template>
  <div class="space-y-8">
    <section v-for="group in grouped" :key="group.key">
      <div class="mb-3 flex items-center gap-3">
        <span class="font-mono text-[10px] tracking-[0.22em] text-ochre">{{ group.code }}</span>
        <h3 class="font-serif text-base text-ink">{{ group.label }}</h3>
        <span class="h-px flex-1 bg-line" aria-hidden="true" />
        <span class="font-mono text-[10px] text-ink-soft">{{ group.items.length }} 件</span>
      </div>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <ArtifactCard
          v-for="artifact in group.items"
          :key="artifact.id"
          :artifact="artifact"
          :drift="driftOf(artifact)"
          @open="open"
        />
      </div>
    </section>
    <div
      v-if="grouped.length === 0"
      class="border border-dashed border-line bg-white/40 px-6 py-10 text-center"
    >
      <p class="font-serif text-sm text-ink">没有符合条件的资源</p>
      <p v-if="emptyDescription" class="mt-1 text-xs text-ink-soft">{{ emptyDescription }}</p>
    </div>
    <ArtifactLightbox ref="lightbox" />
  </div>
</template>
