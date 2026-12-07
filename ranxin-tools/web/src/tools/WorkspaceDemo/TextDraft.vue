<script setup lang="ts">
import { inject, ref } from "vue";
import { appContextKey } from "@/desktop/types";

const app = inject(appContextKey);
if (!app) throw new Error("应用上下文不可用");
const text = ref("你好，Ranxin");
const result = ref("");
const error = ref("");
async function transform() {
  try {
    result.value = String(await app?.request("text-transform", "uppercase.v1", text.value));
    error.value = "";
  } catch {
    error.value = "请先打开文字处理应用，再试一次。";
  }
}
</script>
<template>
  <div class="min-h-full space-y-5 p-5 pb-20 text-slate-700 sm:p-7 sm:pb-20">
    <p class="text-sm text-slate-500">写下文字，交给另一个应用处理。</p>
    <textarea
      v-model="text"
      aria-label="草稿文字"
      class="min-h-32 w-full rounded-xl border border-slate-200 bg-white p-3"
    />
    <div class="flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-full bg-blue-600 px-4 py-2 text-sm text-white"
        @click="app.open('text-transform', text)"
      >
        打开文字处理
      </button>
      <button type="button" class="rounded-full bg-slate-100 px-4 py-2 text-sm" @click="transform">
        请求转换
      </button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-rose-600">{{ error }}</p>
    <p v-if="result" class="rounded-xl bg-blue-50 p-3">{{ result }}</p>
  </div>
</template>
