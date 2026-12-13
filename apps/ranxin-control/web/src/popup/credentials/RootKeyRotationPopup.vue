<script setup lang="ts">
import { Check, Copy, X } from "@lucide/vue";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useApiKeyManagement> }>();
const {
  rotateDialogOpen,
  rotating,
  rotatedKey,
  rotatedCopied,
  submitRotate,
  copyRotatedKey,
  closeRotated,
} = model;
</script>

<template>
  <ConfirmDialog
    v-model="rotateDialogOpen"
    title="轮换内部 Root Key"
    message="轮换后旧 key 立即失效。新明文需更新到 apps/ranxin-view/.env 与 apps/ranxin-agent-memory/.env 的 MCP_API_KEY，并重启两个 MCP 容器后服务间调用才能恢复。确定轮换？"
    confirm-text="轮换"
    danger
    :loading="rotating"
    @confirm="submitRotate"
  />
  <PopupFrame
    :model-value="Boolean(rotatedKey)"
    title="Root Key 已轮换"
    content-class="w-[calc(100vw-2rem)] max-w-xl rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeRotated()"
    ><template v-if="rotatedKey"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">Root Key 已轮换</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeRotated"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div
            class="p-3 rounded-lg bg-rx-warning/10 border border-rx-warning/20 text-sm text-rx-text"
          >
            旧 key 已立即失效，请立即复制新明文并完成以下更新，否则容器出站校验将持续失败：
            <ol class="mt-2 list-decimal list-inside space-y-1 text-xs text-rx-muted">
              <li>
                <code class="font-mono">apps/ranxin-view/.env</code>
                中的 <code class="font-mono">MCP_API_KEY=</code>
              </li>
              <li>
                <code class="font-mono">apps/ranxin-agent-memory/.env</code>
                中的 <code class="font-mono">MCP_API_KEY=</code>
              </li>
              <li>
                重启 <code class="font-mono">ranxinview-mcp-doc</code> 与
                <code class="font-mono">ranxin-agent-memory-mcp</code>
                两个容器
              </li>
              <li>
                本地执行
                <code class="font-mono">bun run env:lock -- --dir ranxin-view</code>
                与
                <code class="font-mono">bun run env:lock -- --dir ranxin-agent-memory</code>
                同步加密入库
              </li>
            </ol>
          </div>

          <div>
            <label for="apikeymanagement-field-6" class="block text-sm text-rx-muted mb-1"
              >新 API Key（明文，仅此一次）</label
            >
            <div class="flex items-center gap-2">
              <code
                class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
                >{{
                  rotatedKey.api_key
                }}</code
              >
              <button
                id="apikeymanagement-field-6"
                type="button"
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary text-sm transition-colors"
                @click="copyRotatedKey"
              >
                <Copy v-if="!rotatedCopied" class="w-4 h-4" />
                <Check v-else class="w-4 h-4" />
                {{ rotatedCopied ? "已复制" : "复制" }}
              </button>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 justify-end border-t border-rx-border px-5 py-4">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeRotated"
          >
            完成
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
