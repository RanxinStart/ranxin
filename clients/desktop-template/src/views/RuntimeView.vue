<script setup lang="ts">
import { useAsyncState } from "@vueuse/core";
import { isDesktop, readRuntimeInfo } from "@/api";

const desktop = isDesktop();
const { state, isLoading, error, execute } = useAsyncState(readRuntimeInfo, null, {
  immediate: desktop,
});
</script>
<template>
  <div>
    <p class="font-mono text-xs uppercase tracking-widest text-brand">
      {{ desktop ? "Tauri · Desktop" : "Vite · Preview" }}
    </p>
    <h1 class="mt-3 text-3xl font-semibold">运行环境</h1>
    <p v-if="!desktop" class="mt-6 text-muted">
      浏览器预览可查看界面与外观设置。请用
      <code>bun run desktop:dev</code>
      打开桌面窗口以读取本机信息。
    </p>
    <section
      v-else
      class="mt-8 overflow-hidden rounded-2xl border border-line bg-panel"
      aria-live="polite"
    >
      <header class="flex items-center justify-between border-b border-line px-6 py-5">
        <h2 class="font-semibold">客户端信息</h2>
        <button
          type="button"
          class="rounded-lg bg-tint px-4 py-2 text-sm text-brand disabled:opacity-60"
          :disabled="isLoading"
          @click="execute()"
        >
          {{ isLoading ? "读取中…" : "重新读取" }}
        </button>
      </header>
      <p v-if="error" class="p-6" role="alert">未能读取运行信息，请重新尝试。</p>
      <dl v-else-if="state" class="grid grid-cols-3 gap-4 p-6">
        <div>
          <dt class="text-sm text-muted">应用版本</dt>
          <dd class="mt-2 font-mono">{{ state.version }}</dd>
        </div>
        <div>
          <dt class="text-sm text-muted">操作系统</dt>
          <dd class="mt-2 font-mono">{{ state.platform }}</dd>
        </div>
        <div>
          <dt class="text-sm text-muted">处理器架构</dt>
          <dd class="mt-2 font-mono">{{ state.architecture }}</dd>
        </div>
      </dl>
    </section>
  </div>
</template>
