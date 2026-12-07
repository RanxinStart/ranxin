<script setup lang="ts">
import SceneGraphCanvas from "../components/SceneGraphCanvas.vue";
import SceneTemplateBar from "../components/SceneTemplateBar.vue";
import type { SceneSession } from "../sceneSession";

const { session } = defineProps<{ session: SceneSession }>();
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-white/70">
    <SceneTemplateBar :session="session" />
    <div class="min-h-0 flex-1">
      <SceneGraphCanvas :session="session" />
    </div>
  </div>
</template>
