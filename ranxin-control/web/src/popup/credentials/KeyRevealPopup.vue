<script setup lang="ts">
import { Braces, Check, Copy, X } from "lucide-vue-next";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useApiKeyManagement> }>();
const { openMcpModal, revealModal, closeReveal, revealCopied, copyRevealKey } = model;
</script>

<template>
  <PopupFrame
    :model-value="Boolean(revealModal.open)"
    title="查看 API Key"
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeReveal()"
    ><template v-if="revealModal.open"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">查看 API Key</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeReveal"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div
            v-if="revealModal.error"
            class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
          >
            {{ revealModal.error }}
          </div>

          <div class="text-sm text-rx-text-secondary">
            客户端：<span class="font-medium text-rx-text">{{ revealModal.clientName }}</span>
            <span class="mx-1 text-rx-muted">·</span>
            前缀：<code class="text-xs">{{ revealModal.keyPrefix }}...</code>
          </div>

          <div v-if="revealModal.loading" class="text-sm text-rx-muted">解密中...</div>

          <div v-else-if="revealModal.apiKey">
            <label for="apikeymanagement-field-3" class="block text-sm text-rx-muted mb-1"
              >API Key（明文）</label
            >
            <div class="flex items-center gap-2">
              <code
                class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
                >{{
                  revealModal.apiKey
                }}</code
              >
              <button
                id="apikeymanagement-field-3"
                type="button"
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary text-sm transition-colors"
                @click="copyRevealKey"
              >
                <Copy v-if="!revealCopied" class="w-4 h-4" />
                <Check v-else class="w-4 h-4" />
                {{ revealCopied ? "已复制" : "复制" }}
              </button>
            </div>
            <div class="flex justify-end mt-4">
              <button
                type="button"
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rx-primary/40 text-rx-primary hover:bg-rx-primary/10 transition-colors text-sm"
                @click="
                  openMcpModal({
                    apiKey: revealModal.apiKey,
                    clientName: revealModal.clientName,
                    keyPrefix: revealModal.keyPrefix,
                  })
                "
              >
                <Braces class="w-4 h-4" />
                生成 MCP 配置
              </button>
            </div>
          </div>
        </div>

        <div class="flex shrink-0 justify-end border-t border-rx-border px-5 py-4">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeReveal"
          >
            关闭
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
