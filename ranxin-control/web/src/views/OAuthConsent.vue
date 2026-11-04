<script setup lang="ts">
import { ArrowRight, Check, Layers3, ShieldCheck } from "lucide-vue-next";
import { computed, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { decideOAuthConsent, getOAuthConsent } from "@/api";
import { useTheme } from "@/composables/useTheme";
import type { OAuthConsentDto } from "@/types/oauth";

useTheme();
const route = useRoute();

const consent = ref<OAuthConsentDto | null>(null);
const error = ref("");
const loading = ref(true);
const submitting = ref(false);
const requestId = computed(() =>
  typeof route.query.request_id === "string" ? route.query.request_id : "",
);
const scopeLabels: Record<string, string> = {
  "blog:read": "读取博客文档与历史版本",
  "blog:write": "创建、修改、删除、还原与回滚博客文档",
  "photo:read": "读取照片日记",
  "photo:write": "上传、修改与删除照片日记",
  "memory:read": "读取与搜索记忆",
  "memory:write": "新增、修改与删除记忆",
};
async function load() {
  try {
    consent.value = await getOAuthConsent(requestId.value);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "授权请求无效";
  } finally {
    loading.value = false;
  }
}
async function decide(approve: boolean) {
  if (!consent.value || submitting.value) return;
  submitting.value = true;
  error.value = "";
  try {
    const r = await decideOAuthConsent(requestId.value, consent.value.csrf_token, approve);
    // The server builds this URL only after exact registered redirect URI validation.
    window.location.assign(r.redirect_url);
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "处理授权失败";
    submitting.value = false;
  }
}
onMounted(load);
</script>
<template>
  <div class="standalone-page">
    <div class="auth-layout">
      <section class="auth-intro">
        <div>
          <span class="brand-mark mb-8"><Layers3 :size="24" /></span>
          <p class="eyebrow">RANXIN / AUTHORIZATION</p>
          <h1>由你决定，<br>访问到哪里。</h1>
          <p class="page-description mt-5">
            确认客户端、服务与权限范围。你可以在控制台的 MCP 授权中随时撤销。
          </p>
        </div>
        <div class="relation-line">
          <span class="relation-node">客户端</span><ArrowRight :size="16" />
          <span class="relation-node">Control</span><ArrowRight :size="16" />
          <span class="relation-node">MCP</span>
        </div>
      </section>
      <section class="auth-form">
        <p class="eyebrow">确认访问权限</p>
        <h2>授权连接服务</h2>
        <p v-if="loading" class="page-description" role="status">正在核对授权请求…</p>
        <div v-if="error" class="notice" role="alert">{{ error }}</div>
        <template v-if="consent"
          ><p class="page-description">
            <strong class="text-rx-text">{{ consent.client_name }}</strong>
            请求以 {{ consent.username }} 的身份访问
            <strong class="text-rx-text">{{ consent.resource_name }}</strong>。
          </p>
          <div class="border border-rx-border rounded-xl p-4 my-5">
            <p class="text-[11px] text-rx-muted mb-3">请求的权限</p>
            <div
              v-for="scope in consent.scope.split(/ /)"
              :key="scope"
              class="flex items-start gap-2 py-2 text-sm"
            >
              <Check :size="16" class="text-rx-primary mt-1 shrink-0" />
              <div>
                <p>{{ scopeLabels[scope] || scope }}</p>
                <p class="font-mono text-[10px] text-rx-muted mt-1">{{ scope }}</p>
              </div>
            </div>
          </div>
          <p class="text-xs text-rx-muted leading-6 break-all">
            返回地址：{{ consent.redirect_uri }}
          </p>
          <p class="text-[11px] text-rx-muted mt-2">
            客户端名称由连接方提供，请核对返回地址及所请求的权限。
          </p>
          <p class="text-xs text-rx-muted mt-3">
            授权最长持续 30 天，期间客户端可刷新令牌。你可以随时撤销。
          </p>
          <div class="grid grid-cols-2 gap-3 mt-6">
            <button type="button" class="button" :disabled="submitting" @click="decide(false)">
              拒绝
            </button><button
              type="button"
              class="button button-primary"
              :disabled="submitting"
              @click="decide(true)"
            >
              {{ submitting ? "处理中…" : "同意授权" }}
            </button>
          </div>
          <div class="auth-footer">
            <span class="inline-flex gap-2 items-center"
              ><ShieldCheck :size="14" />由 Ranxin Control 授权</span
            ><span>访问令牌 1 小时</span>
          </div>
        </template><RouterLink v-else-if="!loading" to="/oauth" class="button mt-5"
          >返回授权管理</RouterLink
        >
      </section>
    </div>
  </div>
</template>
