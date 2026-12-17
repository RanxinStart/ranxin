<script setup lang="ts">
import ArtifactCard from "@/components/artifact/ArtifactCard.vue";
import type { ArtifactView, SnapshotArtifactView } from "@/types/workbench";

defineProps<{ artifacts: (ArtifactView | SnapshotArtifactView)[] }>();
const emit = defineEmits<{
  open: [artifact: ArtifactView, trigger: EventTarget | null];
  inspect: [artifact: ArtifactView];
}>();

function open(artifact: ArtifactView, trigger: EventTarget | null): void {
  emit("open", artifact, trigger);
}
</script>

<template>
  <div class="col-span-full grid grid-cols-subgrid gap-y-1.5">
    <ArtifactCard
      v-for="artifact in artifacts"
      :key="artifact.id"
      :artifact="artifact"
      @open="open"
      @inspect="$emit('inspect', $event)"
    />
  </div>
</template>
