<script setup lang="ts">
import { inject, onUnmounted, ref } from "vue";
import { appContextKey } from "@/desktop/types";
import RoleComposerTab from "./components/RoleComposerTab.vue";

const app = inject(appContextKey);
if (!app) throw new Error("应用上下文不可用");

const tab = ref<{ getText?: () => string } | null>(null);

function getPrompt(): string {
  return tab.value?.getText?.() ?? "";
}

const dispose = app.provide("role-prompt.v1", getPrompt);
onUnmounted(dispose);
</script>

<template>
  <div class="box-border h-full pt-4 pb-20 sm:pt-6">
    <RoleComposerTab ref="tab" />
  </div>
</template>
