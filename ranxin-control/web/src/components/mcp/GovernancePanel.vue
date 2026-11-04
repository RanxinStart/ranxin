<script setup lang="ts">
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
    <div class="section-heading">
      <div>
        <h3 class="panel-title">
          {{ mode === "sync" ? "目录同步" : mode === "profiles" ? "虚拟 MCP 工具组" : "调用记录" }}
        </h3>
        <p class="page-description !mt-1">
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
        <button type="button" class="button" :disabled="loading || busy" @click="load">刷新</button
        ><button
          type="button"
          v-if="mode === 'profiles' && admin"
          class="button button-primary"
          @click="edit()"
        >
          新建工具组
        </button>
      </div>
    </div>
    <p v-if="error" role="alert" class="notice">{{ error }}</p>
    <p v-if="notice" role="status" class="mcp-info">{{ notice }}</p>
    <template v-if="mode === 'sync'"
      ><div v-if="admin" class="panel p-5 mb-5 mcp-form-grid">
        <label
          >服务<select v-model="selected" @change="selectService">
            <option v-for="s in services" :key="s.id" :value="s.id">{{ s.name }}</option>
          </select></label
        ><label
          >自动同步周期（秒，0 为手动）<input
            v-model.number="interval"
            type="number"
            min="0"
            max="86400"
          ></label
        ><label class="!flex-row items-center mcp-full"
          ><input v-model="useRoot" type="checkbox" :disabled="!root" class="!w-auto">引用内部 Root
          Key {{ root?.key_prefix }}（仅签发目录委托，不向 Runtime 提供原密钥）</label
        ><button
          type="button"
          class="button button-primary"
          :disabled="busy || !selected || !useRoot || !root"
          @click="sync"
        >
          保存配置并同步
        </button>
      </div>
      <div class="panel overflow-x-auto">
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
              <td><span class="badge">{{ j.status }}</span></td>
              <td>{{ j.attempts }}</td>
              <td>
                {{ new Date(j.created_at).toLocaleString() }}
                <p>{{ j.error_code }}</p>
              </td>
            </tr>
            <tr v-if="!jobs.length">
              <td colspan="4" class="empty-state">暂无同步任务</td>
            </tr>
          </tbody>
        </table>
      </div></template
    >
    <template v-if="mode === 'profiles'"
      ><div class="grid lg:grid-cols-2 gap-4">
        <article v-for="p in profiles" :key="p.id" class="panel p-6">
          <div class="flex justify-between">
            <h4>{{ p.name }}</h4>
            <span class="badge">{{ p.enabled ? "启用" : "停用" }}</span>
          </div>
          <p class="text-sm text-rx-muted my-3">{{ p.description || "未填写说明" }}</p>
          <code class="block break-all text-xs text-rx-primary">{{ p.endpoint }}</code>
          <p class="text-xs text-rx-muted my-4">
            {{ p.tool_ids.length }} 项成员 · 仅同步成功且启用的工具参与聚合
          </p>
          <div class="flex gap-2">
            <button type="button" class="button" @click="config = p">接入配置</button
            ><button type="button" v-if="admin" class="button" @click="edit(p)">编辑</button
            ><button
              type="button"
              v-if="admin"
              class="button text-rx-danger"
              @click="deleteTarget = p"
            >
              删除
            </button>
          </div>
        </article>
        <p v-if="!profiles.length" class="panel empty-state">
          暂无工具组。先同步服务，再选择成员工具。
        </p>
      </div>
      <div v-if="config" class="panel p-6 mt-5">
        <div class="flex justify-between mb-3">
          <h4>{{ config.name }} · 接入配置</h4>
          <button type="button" class="button" @click="config = null">关闭</button>
        </div>
        <pre class="mcp-code" v-text="clientConfig"></pre>
        <button type="button" class="button mt-3" @click="copy">复制配置</button>
        <p class="text-xs text-rx-muted mt-3">
          在访问凭证中选择此工具组的资源 URI。工具组成员不扩大 Key 或 OAuth 的 scope；命名空间为
          server__tool。
        </p>
      </div></template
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
