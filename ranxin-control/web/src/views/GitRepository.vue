<script setup lang="ts">
import { AlertTriangle, CheckCircle, Download, GitBranch, RefreshCw } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { getGitStatus, pullGitRepo } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import type { GitPullDto, GitStatusDto } from "@/types/git";

const status = ref<GitStatusDto | null>(null);
const loading = ref(false);
const pulling = ref(false);
const error = ref("");
const pullResult = ref<GitPullDto | null>(null);
const lastUpdated = ref<string | null>(null);

async function loadStatus() {
  loading.value = true;
  error.value = "";
  try {
    const res = await getGitStatus();
    status.value = res.data;
    lastUpdated.value = new Date().toLocaleString();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    loading.value = false;
  }
}

async function pull() {
  pulling.value = true;
  error.value = "";
  pullResult.value = null;
  try {
    const res = await pullGitRepo();
    pullResult.value = res.data;
    status.value = res.data.after;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    pulling.value = false;
  }
}

onMounted(loadStatus);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <div>
        <PageHeading />
        <p v-if="lastUpdated" class="text-xs text-rx-muted mt-1">上次同步：{{ lastUpdated }}</p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          @click="loadStatus"
          :disabled="loading"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rx-panel border border-rx-border text-rx-text font-medium hover:bg-rx-panel-elevated disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
          刷新
        </button>
        <button
          type="button"
          @click="pull"
          :disabled="pulling || status?.dirty"
          :title="status?.dirty ? '存在未提交改动，请先提交后再拉取' : ''"
          class="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rx-primary text-rx-on-primary font-medium hover:bg-rx-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Download class="w-4 h-4" />
          {{ pulling ? "拉取中..." : "拉取最新代码" }}
        </button>
      </div>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>

    <div v-if="loading" class="text-rx-muted">加载中...</div>

    <div v-else-if="status" class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center gap-3 mb-3">
          <GitBranch class="w-5 h-5 text-rx-primary" />
          <span class="text-rx-muted text-sm">当前分支</span>
        </div>
        <p class="text-2xl font-bold font-mono">{{ status.branch }}</p>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center gap-3 mb-3">
          <CheckCircle class="w-5 h-5 text-rx-success" />
          <span class="text-rx-muted text-sm">当前 Commit</span>
        </div>
        <div class="flex items-center gap-3 flex-wrap">
          <p class="text-2xl font-bold font-mono">{{ status.commit }}</p>
          <span
            v-if="status.behind === 0"
            class="px-2 py-0.5 rounded text-xs font-medium bg-rx-success/10 text-rx-success border border-rx-success/20"
            >最新</span
          >
          <span
            v-else-if="status.behind !== null && status.behind > 0"
            class="px-2 py-0.5 rounded text-xs font-medium bg-rx-warning/10 text-rx-warning border border-rx-warning/20"
            >落后 {{ status.behind }} 个提交</span
          >
        </div>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center gap-3 mb-3">
          <AlertTriangle
            class="w-5 h-5"
            :class="status.dirty ? 'text-rx-warning' : 'text-rx-success'"
          />
          <span class="text-rx-muted text-sm">工作区状态</span>
        </div>
        <p
          class="text-lg font-medium"
          :class="status.dirty ? 'text-rx-warning' : 'text-rx-success'"
        >
          {{ status.dirty ? "存在未提交改动" : "干净" }}
        </p>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <span class="text-rx-muted text-sm block mb-2">远程地址</span>
        <p class="font-mono text-sm break-all">{{ status.remote_url || "-" }}</p>
      </div>
    </div>

    <div v-if="pullResult" class="bg-rx-panel border border-rx-border rounded-xl p-5">
      <h3 class="text-lg font-medium mb-3">拉取结果</h3>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4 text-sm">
        <div>
          <span class="text-rx-muted">拉取前：</span>
          <span class="font-mono">{{ pullResult.before.commit }}</span>
        </div>
        <div>
          <span class="text-rx-muted">拉取后：</span>
          <span class="font-mono">{{ pullResult.after.commit }}</span>
        </div>
      </div>
      <pre
        class="bg-rx-bg border border-rx-border rounded-lg p-4 overflow-x-auto text-xs font-mono whitespace-pre-wrap"
      >{{ pullResult.output || 'Already up to date.' }}</pre>
    </div>
  </div>
</template>
