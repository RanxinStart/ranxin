<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import { DESKTOP_ORIGIN } from "@shared/ports";
import { onMounted } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { useWorkspaceRefresh } from "@/lib/refreshWorkspace";
import { useRuntimeVersionState } from "@/lib/runtimeVersionState";
import DesktopModeSetting from "./DesktopModeSetting.vue";
import RuntimeVersions from "./RuntimeVersions.vue";

const desktop =
  location.origin === DESKTOP_ORIGIN && !!(window as Window & { __TAURI__?: unknown }).__TAURI__;
const { report, loading, failed, loadedBuild, checkVersion } = useRuntimeVersionState();
const { refresh, refreshing } = useWorkspaceRefresh();
onMounted(checkVersion);
</script>
<template>
  <div class="space-y-5">
    <header>
      <h2 class="text-xl font-semibold tracking-tight">运行与更新</h2>
      <p class="mt-1 text-xs text-ink-soft">管理启动方式并检查实际运行版本。</p>
    </header>
    <DesktopModeSetting v-if="desktop" />
    <p v-else class="rounded-xl border border-line bg-surface p-4 text-xs text-ink-soft">
      启动模式只能在日常桌面版设置。
    </p>
    <RuntimeVersions
      :loaded="loadedBuild"
      :report="report"
      :loading="loading"
      :failed="failed"
      @recheck="checkVersion"
    />
    <section
      class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-3.5"
    >
      <div>
        <h3 class="text-sm font-medium">刷新界面</h3>
        <p class="mt-0.5 text-xs text-ink-soft">
          构建模式按需构建前端、更新后端后刷新；Live 模式保持热更新。请先保存当前编辑。
        </p>
      </div>
      <AppButton :busy="refreshing" @click="refresh"
        ><RefreshCw v-if="!refreshing" :size="14" aria-hidden="true" />刷新界面</AppButton
      >
    </section>
  </div>
</template>
