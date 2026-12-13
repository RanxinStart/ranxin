<script setup lang="ts">
import { computed, inject, onUnmounted } from "vue";
import { appContextKey } from "@/desktop/types";

const app = inject(appContextKey);
if (!app) throw new Error("应用上下文不可用");
const incoming = computed(() => (typeof app.params === "string" ? app.params : ""));
const dispose = app.provide("uppercase.v1", (payload) => {
  if (typeof payload !== "string") throw new Error("需要文字参数");
  return payload.toUpperCase();
});
onUnmounted(dispose);
</script>
<template>
  <div class="min-h-full space-y-5 p-5 pb-20 text-slate-700 sm:p-7 sm:pb-20">
    <p class="text-sm text-slate-500">接收来自其他应用的文字，并提供大写转换能力。</p>
    <div class="rounded-xl bg-slate-50 p-4">{{ incoming || "暂无传入文字" }}</div>
    <div class="rounded-xl bg-violet-50 p-4">
      {{ incoming.toUpperCase() || "转换结果将显示在这里" }}
    </div>
  </div>
</template>
