<script setup lang="ts">
import { X } from "lucide-vue-next";
import type { useConfigCenter } from "@/composables/useConfigCenter";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useConfigCenter> }>();
const {
  versionModal,
  closeVersion,
  versionDiff,
  versionDiffChanged,
  diffLineClass,
  diffLinePrefix,
} = model;
</script>

<template>
  <PopupFrame
    :model-value="Boolean(versionModal.open)"
    title="版本详情"
    content-class="w-[calc(100vw-2rem)] max-w-3xl rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeVersion()"
    ><template v-if="versionModal.open"
      ><div class="flex min-h-0 flex-col">
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">版本详情</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeVersion"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div
            v-if="versionModal.error"
            class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
          >
            {{ versionModal.error }}
          </div>
          <div v-else-if="versionModal.loading" class="text-sm text-rx-muted">加载中...</div>
          <template v-else-if="versionModal.data">
            <div class="space-y-3">
              <div>
                <span class="block text-xs text-rx-muted mb-1">版本哈希</span>
                <code class="text-xs font-mono break-all text-rx-text">{{
                  versionModal.data.version_hash
                }}</code>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <span class="block text-xs text-rx-muted mb-1">创建时间</span>
                  <span class="text-sm text-rx-text">{{
                    new Date(versionModal.data.created_at).toLocaleString()
                  }}</span>
                </div>
                <div>
                  <span class="block text-xs text-rx-muted mb-1">应用人</span>
                  <span class="text-sm text-rx-text">{{
                    versionModal.data.applied_by || "—"
                  }}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg text-xs transition-colors"
                :class="
                  versionModal.tab === 'content'
                    ? 'bg-rx-primary-muted text-rx-primary'
                    : 'border border-rx-border text-rx-muted hover:bg-rx-panel-elevated'
                "
                @click="versionModal.tab = 'content'"
              >
                配置全文
              </button>
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg text-xs transition-colors"
                :class="
                  versionModal.tab === 'diff'
                    ? 'bg-rx-primary-muted text-rx-primary'
                    : 'border border-rx-border text-rx-muted hover:bg-rx-panel-elevated'
                "
                @click="versionModal.tab = 'diff'"
              >
                与当前预览对比
              </button>
              <span
                v-if="versionModal.data.is_active"
                class="ml-auto px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs"
                >生效中</span
              >
            </div>

            <pre
              v-if="versionModal.tab === 'content'"
              class="p-3 text-xs font-mono text-rx-text bg-rx-bg border border-rx-border rounded-lg overflow-auto max-h-[50vh] whitespace-pre-wrap"
            >{{ versionModal.data.content }}</pre>

            <div
              v-else-if="!versionDiffChanged"
              class="p-3 text-xs text-rx-muted bg-rx-bg border border-rx-border rounded-lg"
            >
              该版本与当前预览无差异
            </div>

            <div
              v-else
              class="p-2 bg-rx-bg border border-rx-border rounded-lg overflow-auto max-h-[50vh]"
            >
              <div
                v-for="(line, index) in versionDiff"
                :key="index"
                class="px-2 py-0.5 text-xs font-mono whitespace-pre-wrap break-all"
                :class="diffLineClass(line)"
              >
                <span class="select-none text-rx-text-tertiary">{{ diffLinePrefix(line) }}</span>
                {{ line.text }}
              </div>
            </div>
          </template>
        </div>

        <div class="flex shrink-0 justify-end border-t border-rx-border px-5 py-4">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeVersion"
          >
            关闭
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
