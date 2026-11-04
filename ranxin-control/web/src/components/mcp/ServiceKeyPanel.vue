<script setup lang="ts">
import { RefreshCw, Server } from "lucide-vue-next";
import AppPanel from "@/components/base/AppPanel.vue";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";

const { model, mode } = defineProps<{
  model: ReturnType<typeof useApiKeyManagement>;
  mode: "client" | "service";
}>();
const { rootKey, rootLoading, rootActionError, rotateDialogOpen } = model;
</script>

<template>
  <AppPanel v-if="mode === 'service'" class="mb-6 p-4 sm:p-5">
    <div class="flex items-start justify-between gap-4 flex-wrap">
      <div class="flex items-center gap-3">
        <span class="p-2 rounded-lg bg-rx-primary/10 text-rx-primary">
          <Server class="w-4 h-4" />
        </span>
        <div>
          <h3 class="text-sm font-semibold text-rx-text">内部 Root Key</h3>
          <p class="text-xs text-rx-muted mt-0.5">
            容器 → 后端服务间调用专用，不发给任何客户端，不出现在下方列表
          </p>
        </div>
      </div>
      <button
        type="button"
        class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rx-warning/40 text-rx-warning hover:bg-rx-warning/10 text-sm transition-colors"
        @click="rotateDialogOpen = true"
      >
        <RefreshCw class="w-3.5 h-3.5" />
        轮换
      </button>
    </div>

    <div
      v-if="rootActionError"
      class="mt-3 p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
    >
      {{ rootActionError }}
    </div>

    <div v-if="rootLoading && !rootKey" class="mt-3 text-sm text-rx-muted">加载中...</div>

    <div v-else-if="rootKey" class="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
      <div>
        <span class="block text-xs text-rx-muted mb-1">Key 前缀</span>
        <code class="font-mono text-rx-text">{{ rootKey.key_prefix }}...</code>
      </div>
      <div>
        <span class="block text-xs text-rx-muted mb-1">状态</span>
        <span
          v-if="!rootKey.is_revoked"
          class="px-2 py-0.5 rounded border text-xs text-rx-success bg-rx-success/10 border-rx-success/20"
          >启用</span
        >
        <span
          v-else
          class="px-2 py-0.5 rounded border text-xs text-rx-danger bg-rx-danger/10 border-rx-danger/20"
          >已吊销</span
        >
      </div>
      <div>
        <span class="block text-xs text-rx-muted mb-1">最后校验</span>
        <div v-if="rootKey.last_used_at" class="leading-tight">
          <div class="text-rx-text">{{ new Date(rootKey.last_used_at).toLocaleString() }}</div>
          <div v-if="rootKey.last_used_ip" class="text-xs text-rx-muted font-mono">
            {{ rootKey.last_used_ip }}
          </div>
        </div>
        <span v-else class="text-rx-muted">从未使用</span>
      </div>
      <div>
        <span class="block text-xs text-rx-muted mb-1">创建时间</span>
        <span class="text-rx-text">{{ new Date(rootKey.created_at).toLocaleString() }}</span>
      </div>
    </div>

    <div v-else class="mt-3 text-sm text-rx-muted">
      尚未创建内部 Root Key，点击右上角「轮换」生成。
    </div>
  </AppPanel>
</template>
