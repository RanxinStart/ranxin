<script setup lang="ts">
import { Info, Plus, RefreshCw, Search } from "lucide-vue-next";
import AppBadge from "@/components/base/AppBadge.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppEmptyState from "@/components/base/AppEmptyState.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AppPanel from "@/components/base/AppPanel.vue";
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
  <section>
    <div
      class="mb-5 flex flex-wrap items-center justify-between gap-4 max-sm:items-start max-sm:gap-3.5"
    >
      <div class="max-sm:basis-full">
        <h3 class="text-[15px] font-semibold">服务注册表</h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          登记项目归属、公开入口与资源身份，保留原有 MCP 地址。
        </p>
      </div>
      <div class="flex gap-2">
        <AppButton :disabled="loading" @click="load">
          <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
        </AppButton>
        <AppButton
          v-if="canManage"
          variant="primary"
          :disabled="loading || !projects.length"
          @click="openForm()"
        >
          <Plus :size="15" />注册服务
        </AppButton>
      </div>
    </div>
    <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
    <label
      class="mb-4 flex min-h-10 items-center gap-2.5 rounded-lg border border-rx-border bg-rx-panel px-3 text-rx-muted focus-within:outline-2 focus-within:outline-rx-primary focus-within:outline-offset-2"
      ><Search :size="16" />
      <input
        v-model="search"
        class="w-full min-w-0 border-0 bg-transparent text-xs text-rx-text outline-none"
        aria-label="搜索 MCP 服务"
        placeholder="搜索服务、项目、入口或 target…"
      ></label
    >
    <AppPanel class="overflow-x-auto" :aria-busy="loading">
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
              <AppBadge :tone="service.enabled ? 'success' : 'neutral'">{{
                service.enabled ? "目录启用" : "目录停用"
              }}</AppBadge>
            </td>
            <td class="text-right">
              <AppButton @click="showDetail(service)">详情</AppButton>
            </td>
          </tr>
          <tr v-if="!filtered.length">
            <AppEmptyState as="td" colspan="5">
              {{
                loading
                  ? "正在读取注册表…"
                  : services.length
                    ? "没有匹配的服务。"
                    : "暂无登记的 MCP 服务。请先在项目管理中登记归属项目，再注册服务。"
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
