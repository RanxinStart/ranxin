<script setup lang="ts">
import { HardDrive, RefreshCw, ShieldCheck } from "@lucide/vue";
import { type CacheEntry, type CacheOverview, cacheInstruction } from "@shared/cache";
import { computed, onMounted, ref } from "vue";
import { errorMessage } from "@/api";
import { fetchCacheOverviewApi } from "@/apiCache";
import AppButton from "@/components/base/AppButton.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { managementRequest } from "@/components/services/api";
import { cacheStats, formatByteSize, localUiCacheEntry } from "@/lib/cache";

const server = ref<CacheOverview | null>(null);
const clientEntry = ref<ReturnType<typeof localUiCacheEntry>>(null);
const loading = ref(false);
const error = ref("");
const entries = computed(() => server.value?.entries ?? []);
const stats = computed(() => cacheStats(entries.value));
const asOf = computed(() =>
  server.value ? new Date(server.value.generatedAt).toLocaleTimeString("zh-CN") : "",
);
function instruction(items: readonly CacheEntry[]) {
  if (loading.value || !server.value) return "";
  return managementRequest(cacheInstruction(items), server.value.repositoryRoot);
}
const globalInstruction = computed(() => instruction(entries.value));
const groups = computed(() =>
  [
    { mode: "immediate", title: "工作台服务", hint: "执行后立即清理" },
    { mode: "restart", title: "WebView2", hint: "下次启动工作台时清理" },
  ]
    .map((group) => {
      const items = entries.value
        .filter((item) => item.clearMode === group.mode)
        .map((entry) => ({ ...entry, instruction: instruction([entry]) }));
      return { ...group, items, stats: cacheStats(items), instruction: instruction(items) };
    })
    .filter((group) => group.items.length),
);

async function refresh() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  clientEntry.value = localUiCacheEntry();
  try {
    server.value = await fetchCacheOverviewApi();
  } catch (reason) {
    server.value = null;
    error.value = errorMessage(reason);
  } finally {
    loading.value = false;
  }
}

onMounted(refresh);
</script>
<template>
  <div class="space-y-5" :aria-busy="loading">
    <header class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-xl font-semibold tracking-tight">全局缓存管理</h2>
        <p class="mt-1 text-xs text-ink-soft">清理指令只会复制到剪贴板，不会自动发送或执行。</p>
      </div>
      <AppButton size="sm" :busy="loading" @click="refresh">
        <RefreshCw :size="13" aria-hidden="true" />刷新
      </AppButton>
    </header>

    <p v-if="error" role="alert" class="rounded-lg bg-danger-soft px-3 py-2 text-xs text-danger">
      {{ error }}
    </p>
    <p v-else-if="!server" role="status" class="text-sm text-ink-soft">正在统计缓存占用…</p>

    <template v-if="server">
      <section
        aria-label="缓存统计"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4"
      >
        <div class="space-y-1.5">
          <p class="inline-flex items-center gap-1.5 text-xs text-ink-soft">
            <HardDrive :size="14" aria-hidden="true" />已统计的缓存占用
          </p>
          <p class="text-2xl font-semibold tabular-nums">{{ formatByteSize(stats.sizeBytes) }}</p>
          <p class="text-xs text-ink-soft">{{ stats.fileCount }} 个文件 · {{ asOf }} 更新</p>
          <p v-if="stats.pendingCount" class="text-xs text-ochre">
            已安排 {{ stats.pendingCount }} 项在下次启动清理 ·
            {{ formatByteSize(stats.pendingBytes) }}
          </p>
          <p v-if="stats.unavailable" class="text-xs text-danger">
            {{ stats.unavailable }} 项不可用，已从统计和清理中排除。
          </p>
        </div>
        <CopyInstruction
          v-if="globalInstruction"
          label="全部清理 · 复制给 AI"
          :instruction="globalInstruction"
        />
        <span v-else-if="!loading" class="text-xs text-ink-soft">当前没有可清理项</span>
      </section>

      <section
        v-for="group in groups"
        :key="group.mode"
        :aria-label="group.title"
        class="space-y-2"
      >
        <header class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold">
              {{ group.title }} · {{ formatByteSize(group.stats.sizeBytes) }}
            </h3>
            <p class="mt-1 text-xs text-ink-soft">{{ group.hint }}</p>
          </div>
          <CopyInstruction
            v-if="groups.length > 1 && group.instruction"
            label="本组清理 · 复制给 AI"
            :instruction="group.instruction"
          />
        </header>
        <ul class="divide-y divide-line rounded-xl border border-line bg-surface">
          <li
            v-for="entry in group.items"
            :key="entry.id"
            class="flex flex-wrap items-center justify-between gap-3 p-3.5"
          >
            <div class="min-w-[min(15rem,100%)] flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="text-sm font-medium">{{ entry.name }}</h4>
                <span v-if="entry.unavailable" class="text-xs text-danger">无法安全访问</span>
                <span v-else class="rounded-md bg-paper px-1.5 py-0.5 text-xs text-ink-soft">
                  {{ formatByteSize(entry.sizeBytes) }} · {{ entry.fileCount }} 个文件
                </span>
                <span v-if="entry.pendingRestart" class="text-xs text-ochre">已安排清理</span>
              </div>
              <p class="mt-1 text-xs leading-5 text-ink-soft">{{ entry.description }}</p>
              <code class="break-all font-mono text-[11px] text-ink-soft">{{
                entry.location
              }}</code>
            </div>
            <CopyInstruction
              v-if="entry.instruction"
              label="清理 · 复制给 AI"
              :instruction="entry.instruction"
            />
          </li>
        </ul>
      </section>
      <p v-if="groups.length === 1" class="text-xs text-ink-soft">
        WebView2 资源缓存仅在正式桌面版可用。
      </p>
    </template>

    <aside class="space-y-1.5 rounded-xl border border-line p-3.5 text-xs leading-5 text-ink-soft">
      <h3 class="flex items-center gap-1.5 font-medium text-ink">
        <ShieldCheck :size="15" aria-hidden="true" />受保护的本机数据
      </h3>
      <p>
        窗口会话与最近使用记录
        <span v-if="clientEntry">
          · {{ clientEntry.count }} 个本地存储键，约
          {{ formatByteSize(clientEntry.sizeBytes) }}</span
        >
        <span v-else> · 当前页面无法读取本地存储</span>
      </p>
      <p>这些记录、界面偏好、提示词、脚本、SSH 连接及站点数据均保留，不计入缓存占用。</p>
    </aside>
  </div>
</template>
