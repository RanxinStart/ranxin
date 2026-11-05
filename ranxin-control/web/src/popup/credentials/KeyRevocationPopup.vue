<script setup lang="ts">
import { X } from "lucide-vue-next";
import { AlertDialogCancel } from "reka-ui";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useApiKeyManagement> }>();
const { revokeTarget, revoking, closeRevoke, submitRevoke } = model;
</script>

<template>
  <PopupFrame
    :model-value="Boolean(revokeTarget)"
    title="吊销 API Key"
    :busy="revoking"
    alert
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeRevoke()"
    ><template v-if="revokeTarget"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">吊销 API Key</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeRevoke"
            :disabled="revoking"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <div class="min-h-0 flex-auto overflow-y-auto px-5 py-4 text-sm text-rx-text-secondary">
          确定要吊销客户端
          <span class="font-semibold text-rx-text">{{ revokeTarget.client_name }}</span>
          的 API Key 吗？吊销后该 Key 将无法再访问 MCP 服务。
        </div>
        <div class="flex shrink-0 justify-end gap-3 border-t border-rx-border px-5 py-4">
          <AlertDialogCancel as-child
            ><button
              type="button"
              class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
              :disabled="revoking"
            >
              取消
            </button></AlertDialogCancel
          >
          <button
            type="button"
            class="px-4 py-2 rounded-lg bg-rx-danger hover:bg-rx-danger/90 text-rx-on-danger transition-colors disabled:opacity-50"
            :disabled="revoking"
            @click="submitRevoke"
          >
            {{ revoking ? "处理中..." : "确认吊销" }}
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
