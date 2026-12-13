<script setup lang="ts">
import AppBadge from "@/components/base/AppBadge.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppEmptyState from "@/components/base/AppEmptyState.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AppPanel from "@/components/base/AppPanel.vue";
import { useGovernancePanel } from "@/composables/useGovernancePanel";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import ToolProfilePopup from "@/popup/mcp/ToolProfilePopup.vue";
import GovernanceCallLog from "./GovernanceCallLog.vue";

const props = defineProps<{ mode: "sync" | "profiles" | "calls" }>();
const model = useGovernancePanel(props);
const {
  services,
  profiles,
  jobs,
  loading,
  busy,
  error,
  notice,
  root,
  admin,
  selected,
  interval,
  useRoot,
  deleteTarget,
  config,
  load,
  selectService,
  sync,
  edit,
  remove,
  copy,
} = model;
const { clientConfig } = model;
</script>

<template>
  <section>
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h3 class="text-[15px] font-semibold">
          {{ mode === "sync" ? "目录同步" : mode === "profiles" ? "虚拟 MCP 工具组" : "调用记录" }}
        </h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          {{
            mode === "sync"
              ? "独立采集、完整分页、原子替换；失败保留上次快照。"
              : mode === "profiles"
                ? "一个接入地址，按调用者授权返回可见工具。"
                : "分别记录授权与执行结果；不保存工具参数、结果或凭证。"
          }}
        </p>
      </div>
      <div class="flex gap-2">
        <AppButton :disabled="loading || busy" @click="load">刷新</AppButton>
        <AppButton v-if="mode === 'profiles' && admin" variant="primary" @click="edit()">
          新建工具组
        </AppButton>
      </div>
    </div>
    <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
    <p
      v-if="notice"
      role="status"
      class="mt-5 flex items-start gap-2.5 rounded-lg bg-rx-primary-muted px-[18px] py-[15px] text-xs leading-[1.9] text-rx-primary"
    >
      {{ notice }}
    </p>
    <template v-if="mode === 'sync'"
      ><AppPanel v-if="admin" class="mb-5 grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
        <label class="flex min-w-0 flex-col gap-[7px] text-xs"
          >服务<select
            v-model="selected"
            class="w-full border border-rx-border bg-rx-bg px-[11px] py-[9px] text-rx-text"
            @change="selectService"
          >
            <option v-for="s in services" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select></label
        ><label class="flex min-w-0 flex-col gap-[7px] text-xs"
          >自动同步周期（秒，0 为手动）<input
            v-model.number="interval"
            type="number"
            min="0"
            max="86400"
            class="w-full border border-rx-border bg-rx-bg px-[11px] py-[9px] text-rx-text"
          ></label
        ><label class="flex min-w-0 items-center gap-[7px] text-xs md:col-span-2"
          ><input v-model="useRoot" type="checkbox" :disabled="!root">引用内部 Root Key
          {{ root?.key_prefix }}（仅签发目录委托，不向 Runtime 提供原密钥）</label
        ><AppButton
          variant="primary"
          :disabled="busy || !selected || !useRoot || !root"
          @click="sync"
        >
          保存配置并同步
        </AppButton>
      </AppPanel>
      <AppPanel class="overflow-x-auto">
        <table class="w-full text-left">
          <thead>
            <tr>
              <th>服务</th>
              <th>状态</th>
              <th>尝试次数</th>
              <th>时间 / 错误</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="j in jobs" :key="j.id">
              <td>{{ services.find((s) => s.id === j.service_id)?.name ?? j.service_id }}</td>
              <td><AppBadge>{{ j.status }}</AppBadge></td>
              <td>{{ j.attempts }}</td>
              <td>
                {{ new Date(j.created_at).toLocaleString() }}
                <p>{{ j.error_code }}</p>
              </td>
            </tr>
            <tr v-if="!jobs.length">
              <AppEmptyState as="td" colspan="4">暂无同步任务</AppEmptyState>
            </tr>
          </tbody>
        </table>
      </AppPanel></template
    >
    <template v-if="mode === 'profiles'"
      ><div class="grid lg:grid-cols-2 gap-4">
        <AppPanel v-for="p in profiles" :key="p.id" as="article" class="p-6">
          <div class="flex justify-between">
            <h4>{{ p.name }}</h4>
            <AppBadge>{{ p.enabled ? "启用" : "停用" }}</AppBadge>
          </div>
          <p class="text-sm text-rx-muted my-3">{{ p.description || "未填写说明" }}</p>
          <code class="block break-all text-xs text-rx-primary">{{ p.endpoint }}</code>
          <p class="text-xs text-rx-muted my-4">
            {{ p.tool_ids.length }} 项成员 · 仅同步成功且启用的工具参与聚合
          </p>
          <div class="flex gap-2">
            <AppButton @click="config = p">接入配置</AppButton>
            <AppButton v-if="admin" @click="edit(p)">编辑</AppButton>
            <AppButton v-if="admin" variant="danger" @click="deleteTarget = p">删除</AppButton>
          </div>
        </AppPanel>
        <AppEmptyState
          v-if="!profiles.length"
          class="rounded-xl border border-rx-border bg-rx-panel"
        >
          暂无工具组。先同步服务，再选择成员工具。
        </AppEmptyState>
      </div>
      <AppPanel v-if="config" class="p-6 mt-5">
        <div class="flex justify-between mb-3">
          <h4>{{ config.name }} · 接入配置</h4>
          <AppButton @click="config = null">关闭</AppButton>
        </div>
        <pre
          class="overflow-auto rounded-[9px] border border-rx-border bg-rx-panel-elevated p-[18px] text-xs leading-[1.9]"
          v-text="clientConfig"
        ></pre>
        <AppButton class="mt-3" @click="copy">复制配置</AppButton>
        <p class="text-xs text-rx-muted mt-3">
          在访问凭证中选择此工具组的资源 URI。工具组成员不扩大 Key 或 OAuth 的 scope；命名空间为
          server__tool。
        </p>
      </AppPanel></template
    >
    <GovernanceCallLog :model="model" :mode="mode" />
    <ToolProfilePopup :model="model" />
    <ConfirmDialog
      :model-value="!!deleteTarget"
      title="删除工具组"
      message="删除后该聚合地址将立即停止授权，原项目 MCP 地址不受影响。"
      confirm-text="删除工具组"
      danger
      :loading="busy"
      @update:model-value="!$event && (deleteTarget = null)"
      @confirm="remove"
    />
  </section>
</template>
