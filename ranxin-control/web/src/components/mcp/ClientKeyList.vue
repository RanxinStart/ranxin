<script setup lang="ts">
import { Ban, Braces, Eye } from "lucide-vue-next";
import type { useApiKeyManagement } from "@/composables/useApiKeyManagement";

const { model, mode } = defineProps<{
  model: ReturnType<typeof useApiKeyManagement>;
  mode: "client" | "service";
}>();
const { keys, loading, rotateClientTarget, openMcpModal, openReveal, openRevoke } = model;
</script>

<template>
  <template v-if="mode === 'client'">
    <div class="mb-2 text-sm text-rx-muted">客户端 Keys（发给外部客户端使用）</div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">ID</th>
            <th class="px-4 py-3 font-medium">客户端名称</th>
            <th class="px-4 py-3 font-medium">Key 前缀</th>
            <th class="px-4 py-3 font-medium">状态</th>
            <th class="px-4 py-3 font-medium">创建时间</th>
            <th
              class="px-4 py-3 font-medium"
              title="该 Key 最近一次被子系统向 control 发起校验的时间；读接口此前不校验会显示未使用"
            >
              最后校验
            </th>
            <th class="px-4 py-3 font-medium text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="k in keys"
            :key="k.id"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3 font-mono text-rx-muted">{{ k.id }}</td>
            <td class="px-4 py-3 font-medium">
              {{ k.client_name }}
              <p class="text-xs text-rx-muted mt-1">
                {{ k.policy_mode === "scoped" ? "限定资源 / scope" : "兼容旧 Key" }} ·
                {{ k.expires_at ? new Date(k.expires_at).toLocaleDateString() : "无到期日" }}
              </p>
              <p
                v-for="g in k.grants"
                :key="g.resource + g.target"
                class="text-xs text-rx-muted mt-1 break-all"
              >
                {{ g.scopes.join(" · ") }}<br>{{ g.resource }}
                {{ g.target ? ` / target=${g.target}` : "" }}
              </p>
            </td>
            <td class="px-4 py-3 font-mono text-rx-muted">{{ k.key_prefix }}...</td>
            <td class="px-4 py-3">
              <span
                v-if="!k.is_revoked"
                class="px-2 py-0.5 rounded border text-xs text-rx-success bg-rx-success/10 border-rx-success/20"
              >
                启用
              </span>
              <span
                v-else
                class="px-2 py-0.5 rounded border text-xs text-rx-muted bg-rx-muted/10 border-rx-muted/20"
              >
                已吊销
              </span>
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ new Date(k.created_at).toLocaleString() }}
            </td>
            <td class="px-4 py-3">
              <div v-if="k.last_used_at" class="leading-tight">
                <div class="text-rx-text">{{ new Date(k.last_used_at).toLocaleString() }}</div>
                <div v-if="k.last_used_ip" class="text-xs text-rx-muted font-mono">
                  {{ k.last_used_ip }}
                </div>
              </div>
              <span v-else class="text-rx-muted">从未使用</span>
            </td>
            <td class="px-4 py-3 text-right">
              <button
                type="button"
                class="button"
                :disabled="k.is_revoked"
                @click="rotateClientTarget = k"
              >
                轮换
              </button>
              <button
                type="button"
                class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-text-secondary disabled:opacity-30 disabled:cursor-not-allowed"
                title="查看 Key"
                :disabled="k.is_revoked"
                @click="openReveal(k)"
              >
                <Eye class="w-4 h-4" />
              </button>
              <button
                type="button"
                class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-primary disabled:opacity-30 disabled:cursor-not-allowed"
                title="MCP 接入示例"
                :disabled="k.is_revoked"
                @click="
                  openMcpModal({
                    clientName: k.client_name,
                    keyPrefix: k.key_prefix,
                    grants: k.policy_mode === 'scoped' ? k.grants : undefined,
                  })
                "
              >
                <Braces class="w-4 h-4" />
              </button>
              <button
                type="button"
                class="ml-1 p-1.5 rounded hover:bg-rx-panel-elevated text-rx-danger disabled:opacity-30 disabled:cursor-not-allowed"
                title="吊销"
                :disabled="k.is_revoked"
                @click="openRevoke(k)"
              >
                <Ban class="w-4 h-4" />
              </button>
            </td>
          </tr>
          <tr v-if="keys.length === 0 && !loading">
            <td colspan="7" class="px-4 py-8 text-center text-rx-muted">
              暂无 API Key，点击右上角新建
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </template>
</template>
