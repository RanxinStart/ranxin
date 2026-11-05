<script setup lang="ts">
import { Check, Copy, X } from "lucide-vue-next";
import AppNotice from "@/components/base/AppNotice.vue";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useApiKeyManagement> }>();
const {
  MCP_TARGETS,
  targetError,
  mcpModal,
  selectedMcpTarget,
  availableTargets,
  mcpTargetMeta,
  mcpJson,
  closeMcpModal,
  mcpCopyState,
  copyMcpJson,
} = model;
</script>

<template>
  <PopupFrame
    :model-value="Boolean(mcpModal.open)"
    title="MCP 接入示例"
    content-class="w-[calc(100vw-2rem)] max-w-xl rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeMcpModal()"
    ><template v-if="mcpModal.open"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">MCP 接入示例</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeMcpModal"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div class="text-sm text-rx-text-secondary">
            客户端：<span class="font-medium text-rx-text">{{ mcpModal.clientName }}</span>
            <span class="mx-1 text-rx-muted">·</span>
            端点：<code class="text-xs">{{ mcpTargetMeta?.endpoint || "尚未配置" }}</code>
          </div>

          <!-- 无明文（列表入口）提示 -->
          <div
            v-if="!mcpModal.hasPlainKey"
            class="p-3 rounded-lg bg-rx-warning/10 border border-rx-warning/20 text-sm text-rx-text"
          >
            这里未自动带入 API Key 明文。下方配置中的
            <code class="text-xs">&lt;你的 API Key&gt;</code>
            请替换为你创建时保存的明文（前缀
            <code class="text-xs">{{ mcpModal.keyPrefix }}...</code>
            可在列表中核对）。
          </div>

          <AppNotice v-if="targetError" role="alert">{{ targetError }}</AppNotice>
          <p v-if="!MCP_TARGETS.length" class="text-sm text-rx-muted">
            暂无可用接入项，请先登记 MCP 服务或核对 OAuth 资源配置。
          </p>
          <!-- 选择 MCP 工具集 -->
          <div>
            <label for="apikeymanagement-field-4" class="block text-sm text-rx-muted mb-2"
              >选择要使用的 MCP 服务</label
            >
            <div class="space-y-2">
              <label
                v-for="t in availableTargets"
                :key="t.value"
                class="flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors"
                :class="
                  selectedMcpTarget === t.value
                    ? 'border-rx-primary bg-rx-primary/10'
                    : 'border-rx-border hover:bg-rx-panel-elevated'
                "
              >
                <input
                  id="apikeymanagement-field-4"
                  v-model="selectedMcpTarget"
                  type="radio"
                  :value="t.value"
                  class="mt-0.5 accent-rx-primary"
                >
                <span>
                  <span class="block text-sm font-medium text-rx-text">{{ t.label }}</span>
                  <span class="block text-xs text-rx-muted mt-0.5">{{ t.desc }}</span>
                </span>
              </label>
            </div>
          </div>

          <!-- JSON 配置 -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label for="apikeymanagement-field-5" class="block text-sm text-rx-muted"
                >客户端配置（mcpServers JSON）</label
              >
              <button
                id="apikeymanagement-field-5"
                type="button"
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary text-xs transition-colors"
                :disabled="!mcpJson"
                @click="copyMcpJson"
              >
                <Copy v-if="mcpCopyState !== 'done'" class="w-3.5 h-3.5" />
                <Check v-else class="w-3.5 h-3.5" />
                {{
                  mcpCopyState === "done"
                    ? "已复制"
                    : mcpCopyState === "failed"
                      ? "复制失败"
                      : "复制配置"
                }}
              </button>
            </div>
            <pre
              class="px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono overflow-x-auto max-h-64 overflow-y-auto text-rx-text"
            >{{ mcpJson }}</pre>
            <p class="mt-1.5 text-xs text-rx-muted">
              将配置粘贴到 MCP 客户端的 <code>mcpServers</code> 中即可使用；
              切换上方服务可实时更新配置。
            </p>
          </div>
        </div>

        <div class="flex shrink-0 justify-end border-t border-rx-border px-5 py-4">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeMcpModal"
          >
            关闭
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
