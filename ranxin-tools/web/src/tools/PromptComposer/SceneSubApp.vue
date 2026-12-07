<script setup lang="ts">
import { inject, onMounted, shallowRef } from "vue";
import { appContextKey } from "@/desktop/types";
import SceneCategoriesApp from "./sceneApps/SceneCategoriesApp.vue";
import ScenePreviewApp from "./sceneApps/ScenePreviewApp.vue";
import type { SceneSession } from "./sceneSession";

const app = inject(appContextKey);
if (!app) throw new Error("应用上下文不可用");
const session = shallowRef<SceneSession | null>(null);
onMounted(async () => {
  session.value = (await app.request(
    "prompt-composer-scene",
    "scene-session.v1",
    null,
  )) as SceneSession;
});
</script>
<template>
  <template v-if="session">
    <SceneCategoriesApp v-if="app.appId === 'scene-categories'" :session="session" />
    <ScenePreviewApp v-else :session="session" /></template
  >
  <div v-else class="p-6 text-sm text-slate-500">正在连接所属应用…</div>
</template>
