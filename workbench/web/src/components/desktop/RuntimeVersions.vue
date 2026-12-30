<script setup lang="ts">
import { RefreshCw } from "@lucide/vue";
import type { BuildVersion, RuntimeVersionReport } from "@shared/runtime-version-types";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import { versionStatus } from "@/lib/runtimeVersions";

const props = defineProps<{
  loaded: BuildVersion | null;
  report: RuntimeVersionReport | null;
  loading: boolean;
  failed: boolean;
}>();
defineEmits<{ recheck: [] }>();
const expanded = ref(false);
const state = computed(() => versionStatus(props.loaded, props.report));
const front = {
  unknown: "前端版本信息不足，无法判断。",
  live: "前端使用开发模式，不与静态构建比较。",
  current: "前端已加载当前构建。",
  refresh: "已构建新前端，可手动刷新界面。",
};
const back = {
  unknown: "后端版本信息不足，无法判断。",
  current: "后端运行版本与工作区源码一致。",
  "restart-service": "后端源码已变化。刷新界面时将按需更新 Bun 后端。",
  reopen: "后端源码已变化。如要生效，重开工作台，无需重编 EXE。",
};
function describe(source?: string, time?: string) {
  if (!source) return "未知";
  return source.slice(0, 12) + (time ? ` · ${new Date(time).toLocaleString()}` : "");
}
</script>

<template>
  <section aria-label="运行版本">
    <h3 class="mb-2 pl-1 text-xs font-semibold text-ink-soft">版本状态</h3>
    <div class="overflow-hidden rounded-xl border border-line bg-surface">
      <div class="space-y-3 p-3.5">
        <div class="flex items-center justify-between gap-2">
          <h4 class="text-sm font-medium">运行版本</h4>
          <AppButton size="sm" :busy="loading" @click="$emit('recheck')"
            ><RefreshCw v-if="!loading" :size="13" />重新检查</AppButton
          >
        </div>
        <p v-if="failed" class="text-xs text-ink-soft" role="status">
          当前无法取得版本信息，不判断需要什么操作。
        </p>
        <div class="grid gap-2 @min-[820px]/app:grid-cols-2">
          <div class="rounded-lg bg-paper p-3">
            <span class="text-[11px] font-semibold text-ink-soft">前端</span>
            <p
              class="mt-1 text-xs leading-5"
              :class="state.frontend === 'refresh' ? 'text-accent' : 'text-ink'"
            >
              {{ front[state.frontend] }}
            </p>
          </div>
          <div class="rounded-lg bg-paper p-3">
            <span class="text-[11px] font-semibold text-ink-soft">后端</span>
            <p
              class="mt-1 text-xs leading-5"
              :class="
                state.backend === 'reopen' || state.backend === 'restart-service'
                  ? 'text-accent'
                  : 'text-ink'
              "
            >
              {{ back[state.backend] }}
            </p>
          </div>
        </div>
        <p v-if="state.rebuild" class="rounded-lg bg-ochre/10 p-2.5 text-xs leading-5 text-ochre">
          前端源码有变化，桌面构建模式下点击刷新界面即可构建并更新。
        </p>
      </div>
      <button
        type="button"
        class="flex min-h-10 w-full items-center justify-between border-t border-line px-3.5 text-xs font-medium text-ink-soft hover:bg-paper"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        版本指纹与时间<span aria-hidden="true">{{ expanded ? "−" : "+" }}</span>
      </button>
      <dl
        v-if="expanded"
        class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 border-t border-line px-3.5 py-3 text-[11px]"
      >
        <dt>前端运行</dt>
        <dd class="break-words font-mono text-ink-soft">
          {{ describe(loaded?.source, loaded?.builtAt) }}
        </dd>
        <dt>前端构建</dt>
        <dd class="break-words font-mono text-ink-soft">
          {{ describe(report?.frontendBuilt?.source, report?.frontendBuilt?.builtAt) }}
        </dd>
        <dt>前端源码</dt>
        <dd class="break-words font-mono text-ink-soft">
          {{ describe(report?.frontendSource ?? undefined) }}
        </dd>
        <dt>后端运行</dt>
        <dd class="break-words font-mono text-ink-soft">
          {{ describe(report?.backendRunning?.source, report?.backendRunning?.startedAt) }}
        </dd>
        <dt>后端源码</dt>
        <dd class="break-words font-mono text-ink-soft">
          {{ describe(report?.backendSource ?? undefined) }}
        </dd>
      </dl>
    </div>
  </section>
</template>
