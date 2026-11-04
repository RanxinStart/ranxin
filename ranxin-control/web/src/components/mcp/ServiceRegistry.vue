<script setup lang="ts">
import { Info, Plus, RefreshCw, Search } from "lucide-vue-next";
import { useServiceRegistry } from "@/composables/useServiceRegistry";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import ServiceDetailsPopup from "@/popup/mcp/ServiceDetailsPopup.vue";
import ServiceEditorPopup from "@/popup/mcp/ServiceEditorPopup.vue";

const model = useServiceRegistry();
const {
  services,
  projects,
  loading,
  error,
  search,
  selected,
  canManage,
  confirmUnregister,
  removing,
  filtered,
  health,
  load,
  openForm,
  showDetail,
  unregister,
} = model;
</script>

<template>
  <section class="mcp-registry">
    <div class="section-heading">
      <div>
        <h3 class="panel-title">服务注册表</h3>
        <p class="page-description !mt-1">登记项目归属、公开入口与资源身份，保留原有 MCP 地址。</p>
      </div>
      <div class="flex gap-2">
        <button type="button" class="button" :disabled="loading" @click="load">
          <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
        </button><button
          type="button"
          v-if="canManage"
          class="button button-primary"
          :disabled="loading || !projects.length"
          @click="openForm()"
        >
          <Plus :size="15" />注册服务
        </button>
      </div>
    </div>
    <div v-if="error" role="alert" class="notice">{{ error }}</div>
    <label class="mcp-search mb-4"
      ><Search :size="16" />
      <input
        v-model="search"
        aria-label="搜索 MCP 服务"
        placeholder="搜索服务、项目、入口或 target…"
      ></label
    >
    <div class="panel overflow-x-auto" :aria-busy="loading">
      <table class="w-full text-left">
        <thead class="bg-rx-panel-elevated/50">
          <tr>
            <th>服务 / 项目</th>
            <th>入口 / target</th>
            <th>工具快照</th>
            <th>目录状态</th>
            <th class="text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="service in filtered" :key="service.id" class="border-t border-rx-border">
            <td>
              <button
                type="button"
                class="text-rx-primary font-medium"
                @click="showDetail(service)"
              >
                {{ service.name }}
              </button>
              <p class="text-[11px] text-rx-muted mt-1">{{ service.project_name }}</p>
            </td>
            <td>
              <p class="font-mono text-[11px] break-all">{{ service.endpoint }}</p>
              <p class="text-xs text-rx-muted mt-1">target: {{ service.target || "缺省" }}</p>
            </td>
            <td>
              <p>{{ service.tool_count }} 项</p>
              <p class="text-[11px] text-rx-muted mt-1">{{ health(service.sync_status) }}</p>
            </td>
            <td>
              <span class="badge" :class="service.enabled ? 'text-rx-success' : 'text-rx-muted'">{{
                service.enabled ? "目录启用" : "目录停用"
              }}</span>
            </td>
            <td class="text-right">
              <button type="button" class="button" @click="showDetail(service)">详情</button>
            </td>
          </tr>
          <tr v-if="!filtered.length">
            <td colspan="5" class="empty-state">
              {{
                loading
                  ? "正在读取注册表…"
                  : services.length
                    ? "没有匹配的服务。"
                    : "暂无登记的 MCP 服务。请先在项目管理中登记归属项目，再注册服务。"
              }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="mcp-info">
      <Info :size="17" />
      <p>
        注册只维护控制面元数据，不创建容器、不修改 Entry 路由、不授予 OAuth
        权限。在“目录同步”中引用服务凭证并同步工具；状态仅反映最近一次真实采集结果。
      </p>
    </div>
    <ServiceEditorPopup :model="model" />
    <ServiceDetailsPopup :model="model" />
    <ConfirmDialog
      v-model="confirmUnregister"
      title="注销 MCP 服务登记"
      :message="`将删除「${selected?.name ?? ''}」的注册信息和工具快照，保留审计记录。不会停止容器、修改 Entry 路由或撤销既有令牌；若 OAuth 配置仍包含该资源，接入配置仍可能显示它。`"
      confirm-text="注销登记"
      danger
      :loading="removing"
      @confirm="unregister"
    />
  </section>
</template>
