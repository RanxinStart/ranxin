<script setup lang="ts">
import { Activity, Import, RefreshCw, ScanLine } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { getDiscoveredServices, importDiscoveredServices } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import type { DiscoveredServiceDto } from "@/types/discovery";

const services = ref<DiscoveredServiceDto[]>([]);
const selected = ref<string[]>([]);
const loading = ref(false);
const importing = ref(false);
const error = ref("");
const success = ref("");

async function loadServices() {
  loading.value = true;
  error.value = "";
  success.value = "";
  try {
    const res = await getDiscoveredServices();
    services.value = res.data;
    selected.value = [];
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    loading.value = false;
  }
}

function toggle(service: string) {
  if (selected.value.includes(service)) {
    selected.value = selected.value.filter((s) => s !== service);
  } else {
    selected.value.push(service);
  }
}

function toggleAll() {
  if (selected.value.length === services.value.length) {
    selected.value = [];
  } else {
    selected.value = services.value.map((s) => s.entry_service);
  }
}

async function importServices(status: "registered" | "online") {
  if (selected.value.length === 0) {
    error.value = "请至少选择一个服务";
    return;
  }
  importing.value = true;
  error.value = "";
  success.value = "";
  try {
    await importDiscoveredServices(selected.value, status);
    success.value = `已导入 ${selected.value.length} 个服务（状态：${status === "online" ? "在线" : "已注册"}）`;
    selected.value = [];
    await loadServices();
  } catch (e) {
    error.value = e instanceof Error ? e.message : "请求失败";
  } finally {
    importing.value = false;
  }
}

onMounted(loadServices);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading />
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="loadServices"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          :disabled="importing"
          @click="toggleAll"
        >
          <ScanLine class="w-4 h-4" />
          {{ selected.length === services.length ? "取消全选" : "全选" }}
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          :disabled="importing || selected.length === 0"
          @click="importServices('registered')"
        >
          <Import class="w-4 h-4" />
          导入为已注册
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 bg-rx-success hover:bg-rx-success/80 rounded-lg transition-colors"
          :disabled="importing || selected.length === 0"
          @click="importServices('online')"
        >
          <Activity class="w-4 h-4" />
          导入为在线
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

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium w-10"></th>
            <th class="px-4 py-3 font-medium">Entry 服务</th>
            <th class="px-4 py-3 font-medium">域名</th>
            <th class="px-4 py-3 font-medium">Compose 路径</th>
            <th class="px-4 py-3 font-medium">运行状态</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="svc in services"
            :key="svc.entry_service"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3">
              <input
                type="checkbox"
                :checked="selected.includes(svc.entry_service)"
                class="rounded border-rx-border bg-rx-bg text-rx-primary focus:ring-rx-primary"
                @change="toggle(svc.entry_service)"
              >
            </td>
            <td class="px-4 py-3 font-mono text-rx-text">{{ svc.entry_service }}</td>
            <td class="px-4 py-3">
              {{ svc.domain }}
              <span v-if="svc.extra_domains.length" class="text-xs text-rx-muted ml-1">
                +{{ svc.extra_domains.length }}
              </span>
            </td>
            <td class="px-4 py-3 font-mono text-xs text-rx-muted">{{ svc.compose_file_path }}</td>
            <td class="px-4 py-3">
              <span
                v-if="svc.running"
                class="px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs"
              >
                运行中
              </span>
              <span v-else class="px-2 py-0.5 rounded bg-rx-danger/10 text-rx-danger text-xs">
                未运行
              </span>
              <span v-if="svc.health_status" class="text-xs text-rx-muted ml-2">
                {{ svc.health_status }}
              </span>
            </td>
          </tr>
          <tr v-if="services.length === 0 && !loading">
            <td colspan="5" class="px-4 py-8 text-center text-rx-muted">
              未发现 Entry 服务，请确认 Gateway 配置与容器已启动
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
