<script setup lang="ts">
import { Clock, Eye, Play, RefreshCw, RotateCcw } from "lucide-vue-next";
import PageHeading from "@/components/base/PageHeading.vue";
import { useConfigCenter } from "@/composables/useConfigCenter";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import ConfigVersionPopup from "@/popup/config/ConfigVersionPopup.vue";

const model = useConfigCenter();
const {
  changed,
  applying,
  error,
  success,
  versions,
  applyDialogOpen,
  rollbackDialogOpen,
  rollbackLoading,
  loadPreview,
  applyConfig,
  askRollback,
  doRollback,
  openVersion,
} = model;
const { preview } = model;
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading />
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="loadPreview"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          :disabled="applying"
          @click="applyDialogOpen = true"
        >
          <Play class="w-4 h-4" />
          {{ applying ? "应用中..." : "应用配置" }}
        </button>
      </div>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>
    <div
      v-if="success"
      class="mb-4 p-4 rounded-lg bg-rx-success/10 text-rx-success border border-rx-success/20"
    >
      {{ success }}
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="lg:col-span-2 bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
        <div
          class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm"
        >
          <Eye class="w-4 h-4" />
          配置预览
          <span
            v-if="changed"
            class="ml-2 px-2 py-0.5 rounded bg-rx-warning/10 text-rx-warning text-xs"
            >有变更</span
          >
        </div>
        <pre
          class="p-4 text-xs font-mono text-rx-text overflow-auto max-h-[600px] whitespace-pre-wrap"
          v-text="preview || '加载中...'"
        ></pre>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
        <div
          class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm"
        >
          <Clock class="w-4 h-4" />
          历史版本
        </div>
        <div class="divide-y divide-rx-border max-h-[600px] overflow-auto">
          <div
            v-for="version in versions"
            :key="version.id"
            class="px-4 py-3 hover:bg-rx-panel-elevated/50"
          >
            <div class="flex items-center justify-between">
              <span class="font-mono text-xs text-rx-muted">{{
                version.version_hash.slice(0, 12)
              }}</span>
              <span
                v-if="version.is_active"
                class="px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs"
                >生效中</span
              >
            </div>
            <div class="text-xs text-rx-muted mt-1">
              {{ version.created_at ? new Date(version.created_at).toLocaleString() : "-" }}
            </div>
            <div class="text-xs text-rx-muted mt-0.5">应用人：{{ version.applied_by || "—" }}</div>
            <div class="flex items-center gap-3 mt-2">
              <button
                type="button"
                class="flex items-center gap-1 text-xs text-rx-primary hover:text-rx-primary-hover"
                @click="openVersion(version)"
              >
                <Eye class="w-3 h-3" />
                查看
              </button>
              <button
                type="button"
                v-if="!version.is_active"
                class="flex items-center gap-1 text-xs text-rx-primary hover:text-rx-primary-hover"
                @click="askRollback(version.id)"
              >
                <RotateCcw class="w-3 h-3" />
                回滚到此版本
              </button>
            </div>
          </div>
          <div v-if="versions.length === 0" class="px-4 py-8 text-center text-rx-muted text-sm">
            暂无历史版本
          </div>
        </div>
      </div>
    </div>

    <ConfigVersionPopup :model="model" />

    <ConfirmDialog
      v-model="applyDialogOpen"
      title="应用配置"
      message="确定要应用当前配置到 Gateway 吗？"
      confirm-text="应用"
      :loading="applying"
      @confirm="applyConfig"
    />

    <ConfirmDialog
      v-model="rollbackDialogOpen"
      title="版本回滚"
      message="确定要回滚到该版本吗？"
      confirm-text="回滚"
      :loading="rollbackLoading"
      @confirm="doRollback"
    />
  </div>
</template>
