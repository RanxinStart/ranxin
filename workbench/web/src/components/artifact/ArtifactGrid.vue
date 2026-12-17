<script setup lang="ts">
import ArtifactCard from "@/components/artifact/ArtifactCard.vue";
import type { ArtifactView, SnapshotArtifactView } from "@/types/workbench";

defineProps<{
  artifacts: (ArtifactView | SnapshotArtifactView)[];
  versions?: ReadonlyMap<string, string>;
}>();
const emit = defineEmits<{
  open: [artifact: ArtifactView, trigger: EventTarget | null];
  inspect: [artifact: ArtifactView];
  selectVersion: [key: string];
}>();

function open(artifact: ArtifactView, trigger: EventTarget | null): void {
  emit("open", artifact, trigger);
}
</script>

<template>
  <div class="col-span-full grid grid-cols-subgrid gap-y-1.5">
    <div
      v-for="artifact in artifacts"
      :key="artifact.id"
      class="relative min-w-0"
      :data-gallery-resource="artifact.id"
    >
      <ArtifactCard :artifact="artifact" @open="open" @inspect="$emit('inspect', $event)" />
      <button
        v-if="versions && versions.size > 1 && versions.has(artifact.versionKey)"
        type="button"
        :data-gallery-version="artifact.versionKey"
        class="absolute top-2.5 left-2.5 max-w-[70%] truncate rounded-md bg-surface/90 px-1.5 py-0.5 text-[10px] font-medium text-ink-soft shadow-xs backdrop-blur-md hover:bg-accent-soft hover:text-accent"
        :title="'仅看 ' + versions.get(artifact.versionKey)"
        @click="$emit('selectVersion', artifact.versionKey)"
      >
        {{ versions.get(artifact.versionKey) }}
      </button>
    </div>
  </div>
</template>
