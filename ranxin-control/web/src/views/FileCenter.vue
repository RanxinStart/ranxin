<script setup lang="ts">
import { useAsyncState } from "@vueuse/core";
import { getFileObjects } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";

const {
  state: files,
  error,
  isLoading,
  execute,
} = useAsyncState(async () => (await getFileObjects()).data, [], { resetOnExecute: false });
const sizes = new Intl.NumberFormat("zh-CN", {
  style: "unit",
  unit: "kilobyte",
  maximumFractionDigits: 1,
});
</script>

<template>
  <div>
    <div class="mb-6 flex flex-wrap items-start justify-between gap-4">
      <PageHeading />
      <button
        type="button"
        class="rounded-lg border border-rx-border px-4 py-2 hover:bg-rx-panel-elevated"
        :disabled="isLoading"
        @click="execute()"
      >
        刷新
      </button>
    </div>
    <p v-if="error" role="alert" class="mb-4 text-rx-danger">
      {{ error instanceof Error ? error.message : "文件查询失败" }}
    </p>
    <p v-else-if="isLoading && !files.length" role="status">正在查询文件…</p>
    <p v-else-if="!files.length" class="rounded-lg border border-rx-border p-6">暂无文件。</p>
    <div v-else class="overflow-x-auto rounded-xl border border-rx-border bg-rx-panel">
      <table class="w-full text-left text-sm">
        <caption class="sr-only">
          最近 100 个已登记文件
        </caption>
        <thead class="border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3" scope="col">归属</th>
            <th class="px-4 py-3" scope="col">文件 ID</th>
            <th class="px-4 py-3" scope="col">大小</th>
            <th class="px-4 py-3" scope="col">SHA-256</th>
            <th class="px-4 py-3" scope="col">写入时间</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="file in files" :key="file.id" class="border-b border-rx-border last:border-0">
            <td class="px-4 py-3">{{ file.project }}</td>
            <td class="whitespace-nowrap px-4 py-3 font-mono">{{ file.id }}</td>
            <td class="whitespace-nowrap px-4 py-3">{{ sizes.format(file.byte_size / 1000) }}</td>
            <td class="px-4 py-3 font-mono" :title="file.sha256">{{ file.sha256 }}</td>
            <td class="whitespace-nowrap px-4 py-3">
              {{ new Date(file.created_at).toLocaleString("zh-CN") }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
