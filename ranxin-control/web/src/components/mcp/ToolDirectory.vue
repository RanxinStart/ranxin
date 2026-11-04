<script setup lang="ts">
import { Info, RefreshCw, Search } from "lucide-vue-next";
import { computed, onMounted, ref } from "vue";
import { getMcpTools, updateMcpToolPolicy } from "@/api";
import { currentUser } from "@/auth";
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
    <div class="section-heading">
      <div>
        <h3 class="panel-title">工具目录</h3>
        <p class="page-description !mt-1">控制台中的工具快照，不代表调用者已经获得执行权限。</p>
      </div>
      <button type="button" class="button" :disabled="loading" @click="load">
        <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
      </button>
    </div>
    <div v-if="error" class="notice" role="alert">{{ error }}</div>
    <label class="mcp-search mb-4"
      ><Search :size="16" />
      <input
        v-model="search"
        aria-label="搜索 MCP 工具"
        placeholder="搜索工具名称、说明或来源服务…"
      ></label
    >
    <div class="panel overflow-x-auto" :aria-busy="loading">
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
              ><span v-for="scope in tool.required_scopes" :key="scope" class="badge font-mono">{{
                scope
              }}</span>
            </td>
            <td>
              <span
                class="badge"
                :class="tool.snapshot_stale ? 'text-rx-warning' : 'text-rx-success'"
                >{{
                  tool.snapshot_stale ? "待复核" : "已同步"
                }}</span
              >
            </td>
          </tr>
          <tr v-if="!filtered.length">
            <td colspan="4" class="empty-state">
              {{
                loading
                  ? "正在读取工具快照…"
                  : tools.length
                    ? "没有匹配的工具。"
                    : "还没有工具快照。请在目录同步中选择服务凭证引用并发起同步。"
              }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="mcp-info">
      <Info :size="17" />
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
