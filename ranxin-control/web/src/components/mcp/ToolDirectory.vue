<script setup lang="ts">
import { Info, RefreshCw, Search } from "lucide-vue-next";
import { computed, onMounted, ref } from "vue";
import { getMcpTools, updateMcpToolPolicy } from "@/api";
import { currentUser } from "@/auth";
import AppBadge from "@/components/base/AppBadge.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppEmptyState from "@/components/base/AppEmptyState.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AppPanel from "@/components/base/AppPanel.vue";
import ToolDetailsPopup from "@/popup/mcp/ToolDetailsPopup.vue";
import type { McpToolDto } from "@/types/mcp";

const tools = ref<McpToolDto[]>([]),
  selected = ref<McpToolDto | null>(null);
const scopes = ref(""),
  enabled = ref(true),
  saving = ref(false);
const admin = computed(() => currentUser.value?.role === "super_admin");
async function savePolicy() {
  if (!selected.value) return;
  saving.value = true;
  error.value = "";
  try {
    await updateMcpToolPolicy(selected.value.id, {
      required_scopes: scopes.value.split(/[\s,]+/).filter(Boolean),
      enabled: enabled.value,
    });
    dialog.value = false;
    await load();
  } catch (e) {
    error.value = String(e);
  } finally {
    saving.value = false;
  }
}
const loading = ref(false),
  error = ref(""),
  search = ref(""),
  dialog = ref(false);
const filtered = computed(() =>
  tools.value.filter((t) =>
    `${t.name} ${t.title ?? ""} ${t.description ?? ""} ${t.service_name}`
      .toLowerCase()
      .includes(search.value.toLowerCase()),
  ),
);
async function load() {
  loading.value = true;
  error.value = "";
  try {
    tools.value = (await getMcpTools()).data;
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "读取工具目录失败";
  } finally {
    loading.value = false;
  }
}
function detail(tool: McpToolDto) {
  selected.value = tool;
  scopes.value = tool.required_scopes.join(" ");
  enabled.value = tool.enabled;
  dialog.value = true;
}
onMounted(load);
</script>
<template>
  <section>
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h3 class="text-[15px] font-semibold">工具目录</h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          控制台中的工具快照，不代表调用者已经获得执行权限。
        </p>
      </div>
      <AppButton :disabled="loading" @click="load">
        <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
      </AppButton>
    </div>
    <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
    <label
      class="mb-4 flex min-h-10 items-center gap-2.5 rounded-lg border border-rx-border bg-rx-panel px-3 text-rx-muted focus-within:outline-2 focus-within:outline-rx-primary focus-within:outline-offset-2"
      ><Search :size="16" />
      <input
        v-model="search"
        class="w-full min-w-0 border-0 bg-transparent text-xs text-rx-text outline-none"
        aria-label="搜索 MCP 工具"
        placeholder="搜索工具名称、说明或来源服务…"
      ></label
    >
    <AppPanel class="overflow-x-auto" :aria-busy="loading">
      <table class="w-full text-left">
        <thead class="bg-rx-panel-elevated/50">
          <tr>
            <th>工具</th>
            <th>来源服务</th>
            <th>权限映射</th>
            <th>快照</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="tool in filtered" :key="tool.id" class="border-t border-rx-border">
            <td>
              <button type="button" class="text-rx-primary font-mono text-xs" @click="detail(tool)">
                {{ tool.name }}
              </button>
              <p class="text-xs text-rx-muted mt-1">{{ tool.title || tool.description }}</p>
            </td>
            <td>
              {{ tool.service_name }}
              <p v-if="!tool.service_enabled" class="text-xs text-rx-muted">目录已停用</p>
            </td>
            <td>
              <span v-if="!tool.required_scopes.length" class="text-xs text-rx-muted">尚未配置</span
              ><AppBadge v-for="scope in tool.required_scopes" :key="scope" class="font-mono">{{
                scope
              }}</AppBadge>
            </td>
            <td>
              <AppBadge :tone="tool.snapshot_stale ? 'warning' : 'success'">{{
                tool.snapshot_stale ? "待复核" : "已同步"
              }}</AppBadge>
            </td>
          </tr>
          <tr v-if="!filtered.length">
            <AppEmptyState as="td" colspan="4">
              {{
                loading
                  ? "正在读取工具快照…"
                  : tools.length
                    ? "没有匹配的工具。"
                    : "还没有工具快照。请在目录同步中选择服务凭证引用并发起同步。"
              }}
            </AppEmptyState>
          </tr>
        </tbody>
      </table>
    </AppPanel>
    <div
      class="mt-5 flex items-start gap-2.5 rounded-lg bg-rx-primary-muted px-[18px] py-[15px] text-xs leading-[1.9] text-rx-primary"
    >
      <Info :size="17" class="mt-[3px] shrink-0" />
      <p>
        scope 映射必须明确维护，不从工具名称或 annotations 自动授予权限。目录接口单次最多返回 1000
        项；聚合入口按调用者权限分页返回可见工具。
      </p>
    </div>
    <ToolDetailsPopup
      v-model:open="dialog"
      v-model:scopes="scopes"
      v-model:enabled="enabled"
      :selected="selected"
      :admin="admin"
      :saving="saving"
      :error="error"
      @save="savePolicy"
    />
  </section>
</template>
