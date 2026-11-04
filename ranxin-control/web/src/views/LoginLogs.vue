<script setup lang="ts">
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  ScrollText,
  XCircle,
} from "lucide-vue-next";
import { onMounted, ref, watch } from "vue";
import { getLoginLogs } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import type { LoginLogDto } from "@/types/auth";

/** 登录日志项 */

/** 分页响应 */

/** 筛选选项 */
type FilterValue = "all" | "success" | "failed";

const logs = ref<LoginLogDto[]>([]);
const total = ref(0);
const page = ref(1);
const size = ref(20);
const filter = ref<FilterValue>("all");

const loading = ref(false);
const error = ref("");

/** 总页数 */
function totalPages() {
  return Math.max(1, Math.ceil(total.value / size.value));
}

async function loadLogs() {
  loading.value = true;
  error.value = "";
  try {
    const params: { page?: number; size?: number; success?: boolean } = {
      page: page.value,
      size: size.value,
    };
    if (filter.value === "success") params.success = true;
    else if (filter.value === "failed") params.success = false;

    const res = await getLoginLogs(params);
    logs.value = res.data.items;
    total.value = res.data.total;
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    loading.value = false;
  }
}

/** 切换筛选条件时重置到第一页 */
function setFilter(f: FilterValue) {
  filter.value = f;
  page.value = 1;
  loadLogs();
}

function prevPage() {
  if (page.value <= 1) return;
  page.value--;
  loadLogs();
}

function nextPage() {
  if (page.value >= totalPages()) return;
  page.value++;
  loadLogs();
}

/** 截断过长的 User-Agent */
function truncateUA(ua: string | null, len = 60) {
  if (!ua) return "-";
  return ua.length > len ? ua.slice(0, len) + "…" : ua;
}

watch(page, loadLogs);
onMounted(loadLogs);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading />
      <button
        type="button"
        class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
        @click="loadLogs"
      >
        <RefreshCw class="w-4 h-4" />
        刷新
      </button>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>

    <!-- 筛选 -->
    <div class="flex items-center gap-2 mb-4">
      <ScrollText class="w-4 h-4 text-rx-muted" />
      <span class="text-sm text-rx-muted mr-2">筛选：</span>
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg text-sm transition-colors border"
        :class="
          filter === 'all'
            ? 'bg-rx-primary/10 text-rx-primary border-rx-primary/30'
            : 'text-rx-text-secondary border-rx-border hover:bg-rx-panel-elevated'
        "
        @click="setFilter('all')"
      >
        全部
      </button>
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg text-sm transition-colors border"
        :class="
          filter === 'success'
            ? 'bg-rx-success/10 text-rx-success border-rx-success/30'
            : 'text-rx-text-secondary border-rx-border hover:bg-rx-panel-elevated'
        "
        @click="setFilter('success')"
      >
        仅成功
      </button>
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg text-sm transition-colors border"
        :class="
          filter === 'failed'
            ? 'bg-rx-danger/10 text-rx-danger border-rx-danger/30'
            : 'text-rx-text-secondary border-rx-border hover:bg-rx-panel-elevated'
        "
        @click="setFilter('failed')"
      >
        仅失败
      </button>
    </div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">ID</th>
            <th class="px-4 py-3 font-medium">用户 ID</th>
            <th class="px-4 py-3 font-medium">用户名</th>
            <th class="px-4 py-3 font-medium">IP</th>
            <th class="px-4 py-3 font-medium">User-Agent</th>
            <th class="px-4 py-3 font-medium">结果</th>
            <th class="px-4 py-3 font-medium">失败原因</th>
            <th class="px-4 py-3 font-medium">时间</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="log in logs"
            :key="log.id"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3 font-mono text-rx-muted">{{ log.id }}</td>
            <td class="px-4 py-3 font-mono text-rx-muted">{{ log.user_id ?? "-" }}</td>
            <td class="px-4 py-3">{{ log.username || "-" }}</td>
            <td class="px-4 py-3 font-mono text-xs text-rx-muted">{{ log.ip || "-" }}</td>
            <td
              class="px-4 py-3 text-xs text-rx-muted max-w-xs truncate"
              :title="log.user_agent || ''"
            >
              {{ truncateUA(log.user_agent) }}
            </td>
            <td class="px-4 py-3">
              <span
                v-if="log.success"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-rx-success/10 text-rx-success border border-rx-success/20"
              >
                <CheckCircle2 class="w-3.5 h-3.5" />
                成功
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
              >
                <XCircle class="w-3.5 h-3.5" />
                失败
              </span>
            </td>
            <td class="px-4 py-3 text-xs text-rx-muted">
              {{ log.failure_reason || "-" }}
            </td>
            <td class="px-4 py-3 text-rx-muted whitespace-nowrap">
              {{ new Date(log.created_at).toLocaleString() }}
            </td>
          </tr>
          <tr v-if="logs.length === 0 && !loading">
            <td colspan="8" class="px-4 py-8 text-center text-rx-muted">暂无登录日志</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 分页 -->
    <div class="flex items-center justify-between mt-4 text-sm">
      <span class="text-rx-muted"> 共 {{ total }} 条，第 {{ page }} / {{ totalPages() }} 页 </span>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rx-border hover:bg-rx-panel-elevated disabled:opacity-30 disabled:cursor-not-allowed"
          :disabled="page <= 1"
          @click="prevPage"
        >
          <ChevronLeft class="w-4 h-4" />
          上一页
        </button>
        <button
          type="button"
          class="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-rx-border hover:bg-rx-panel-elevated disabled:opacity-30 disabled:cursor-not-allowed"
          :disabled="page >= totalPages()"
          @click="nextPage"
        >
          下一页
          <ChevronRight class="w-4 h-4" />
        </button>
      </div>
    </div>
  </div>
</template>
