<script setup lang="ts">
import { inject, onMounted, onUnmounted, shallowRef } from "vue";
import { appContextKey } from "@/desktop/types";
import SceneCategoriesApp from "./sceneApps/SceneCategoriesApp.vue";
import ScenePreviewApp from "./sceneApps/ScenePreviewApp.vue";
import type { SceneSession } from "./sceneSession";

const injected = inject(appContextKey);
if (!injected) throw new Error("应用上下文不可用");
const app = injected;
const session = shallowRef<SceneSession | null>(null);
let retryTimer: number | undefined;

async function connect() {
  try {
    session.value = (await app.request(
      "prompt-composer-scene",
      "scene-session.v1",
      null,
    )) as SceneSession;
  } catch {
    // 父应用是异步组件，首次快速打开子应用时能力可能还没注册，等待重试
  }
}

onMounted(() => {
  void connect();
  retryTimer = window.setInterval(() => {
    if (!session.value) void connect();
  }, 200);
});
onUnmounted(() => {
  if (retryTimer) window.clearInterval(retryTimer);
});
</script>
<template>
  <template v-if="session">
    <SceneCategoriesApp v-if="app.appId === 'scene-categories'" :session="session" />
    <ScenePreviewApp v-else :session="session" /></template
  >
  <div v-else class="p-6 text-sm text-slate-500">正在连接所属应用…</div>
</template>
