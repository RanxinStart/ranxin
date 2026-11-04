<script setup lang="ts">
import { ArrowRight, Ban, Link2, RefreshCw, ShieldCheck } from "lucide-vue-next";
import { onMounted, ref } from "vue";
import { getOAuthGrants, getOAuthResources, revokeOAuthGrant } from "@/api";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import type { OAuthGrantDto, OAuthResourceDto } from "@/types/oauth";

const resources = ref<OAuthResourceDto[]>([]);
const grants = ref<OAuthGrantDto[]>([]);
const loading = ref(false);
const error = ref("");
const revokeTarget = ref<OAuthGrantDto | null>(null);
const confirmOpen = ref(false);
const revoking = ref(false);
function date(value: string) {
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
}
function status(grant: OAuthGrantDto) {
  return grant.revoked ? "已撤销" : new Date(grant.expires_at) <= new Date() ? "已到期" : "有效";
}
async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [r, g] = await Promise.all([getOAuthResources(), getOAuthGrants()]);
    resources.value = r.data;
    grants.value = g.data;
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "加载授权失败";
  } finally {
    loading.value = false;
  }
}
function askRevoke(grant: OAuthGrantDto) {
  revokeTarget.value = grant;
  confirmOpen.value = true;
}
async function revoke() {
  if (!revokeTarget.value || revoking.value) return;
  revoking.value = true;
  try {
    await revokeOAuthGrant(revokeTarget.value.id);
    confirmOpen.value = false;
    await load();
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "撤销失败";
  } finally {
    revoking.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div>
    <div class="flex items-start justify-between gap-4">
      <div>
        <h3 class="panel-title">OAuth 授权关系</h3>
        <p class="page-description !mt-1">查看当前用户授予客户端的资源与权限。</p>
      </div>
      <button type="button" class="button mt-6" :disabled="loading" @click="load">
        <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />刷新
      </button>
    </div>
    <div v-if="error" role="alert" class="notice">{{ error }}</div>
    <section class="panel p-6 md:p-7">
      <div class="section-heading">
        <div>
          <p class="eyebrow">ONE IDENTITY / MULTIPLE RESOURCES</p>
          <h3 class="panel-title">统一授权，按服务划分权限</h3>
        </div>
        <ShieldCheck :size="23" class="text-rx-primary" />
      </div>
      <div class="grid md:grid-cols-[180px_32px_1fr] gap-4 items-center">
        <div class="relation-node">
          <p class="text-sm font-semibold">Ranxin Control</p>
          <p class="text-xs text-rx-muted mt-2">登录 · 授权 · 撤销</p>
        </div>
        <ArrowRight :size="18" class="text-rx-muted justify-self-center rotate-90 md:rotate-0" />
        <div class="grid sm:grid-cols-2 gap-3">
          <article
            v-for="resource in resources"
            :key="resource.resource"
            class="border border-rx-border rounded-xl p-4 min-w-0"
          >
            <h4 class="text-sm font-medium flex gap-2 items-center">
              <Link2 :size="15" class="text-rx-primary" />{{ resource.name }}
            </h4>
            <p class="font-mono text-[11px] text-rx-muted break-all my-3">
              {{ resource.resource }}
            </p>
            <div class="flex flex-wrap gap-2">
              <span v-for="scope in resource.scopes" :key="scope" class="badge font-mono">{{
                scope
              }}</span>
            </div>
          </article>
        </div>
      </div>
      <p class="page-description mt-5">
        在 ChatGPT 或其他 MCP 客户端选择
        OAuth，连接时回到这里登录并确认权限。每份授权仅用于对应的服务。
      </p>
    </section>
    <section class="mt-8">
      <div class="section-heading">
        <div>
          <h3 class="panel-title">我的客户端授权</h3>
          <p class="page-description !mt-1">撤销后，该授权的访问令牌和刷新令牌立即失效。</p>
        </div>
        <span class="badge">{{ grants.length }} 条记录</span>
      </div>
      <div class="panel overflow-x-auto" :aria-busy="loading">
        <table class="w-full text-left">
          <thead class="bg-rx-panel-elevated/50 border-b border-rx-border">
            <tr>
              <th>客户端 / 目标服务</th>
              <th>授予的权限</th>
              <th>授权时间 / 最晚到期</th>
              <th>状态</th>
              <th class="text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="grant in grants"
              :key="grant.id"
              class="border-b border-rx-border last:border-0"
            >
              <td>
                <p class="font-medium">{{ grant.client_name }}</p>
                <p class="text-[11px] font-mono text-rx-muted mt-1">{{ grant.resource }}</p>
              </td>
              <td>
                <div class="flex gap-1 flex-wrap">
                  <span
                    v-for="scope in grant.scope.split(/ /)"
                    :key="scope"
                    class="badge font-mono"
                    >{{
                      scope
                    }}</span
                  >
                </div>
              </td>
              <td class="text-xs">
                <p>{{ date(grant.created_at) }}</p>
                <p class="text-rx-muted mt-1">{{ date(grant.expires_at) }}</p>
              </td>
              <td>
                <span
                  class="badge"
                  :class="status(grant) === '有效' ? 'text-rx-success' : 'text-rx-muted'"
                  >{{
                    status(grant)
                  }}</span
                >
              </td>
              <td class="text-right">
                <button
                  type="button"
                  class="button text-rx-danger"
                  :disabled="status(grant) !== '有效'"
                  @click="askRevoke(grant)"
                >
                  <Ban :size="14" />撤销
                </button>
              </td>
            </tr>
            <tr v-if="!grants.length">
              <td colspan="5" class="empty-state">
                {{
                  loading
                    ? "正在读取授权记录…"
                    : "还没有授权记录。在 MCP 客户端连接服务并完成授权后，记录会显示在这里。"
                }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <ConfirmDialog
      v-model="confirmOpen"
      title="撤销客户端授权"
      :message="`撤销「${revokeTarget?.client_name ?? ''}」对 ${revokeTarget?.resource ?? ''} 的访问权限？客户端需要重新获得你的授权才能继续访问。`"
      confirm-text="撤销授权"
      danger
      :loading="revoking"
      @confirm="revoke"
    />
  </div>
</template>
