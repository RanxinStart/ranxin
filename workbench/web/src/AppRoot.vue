<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import WorkspaceShell from "@/layouts/WorkspaceShell.vue";
import { preferenceSyncIssue, retryPreferenceSync } from "@/lib/desktopPreferences";

const ready = ref(false);
void useRouter()
  .isReady()
  .then(() => {
    ready.value = true;
  });
</script>
<template>
  <WorkspaceShell v-if="ready" />
  <aside
    v-if="ready && preferenceSyncIssue"
    role="alert"
    class="fixed right-3 bottom-20 z-[10000] flex max-w-[90vw] items-center gap-2 rounded-xl border border-line bg-surface px-3 py-2 text-sm text-danger shadow-lg"
  >
    {{ preferenceSyncIssue }}
    <button
      type="button"
      class="shrink-0 rounded px-1.5 py-1 text-accent hover:bg-accent-soft"
      @click="retryPreferenceSync"
    >
      重试
    </button>
  </aside>
</template>
