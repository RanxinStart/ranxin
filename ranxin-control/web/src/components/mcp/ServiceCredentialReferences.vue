<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getRootApiKey } from "@/api";
import AppBadge from "@/components/base/AppBadge.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AppPanel from "@/components/base/AppPanel.vue";

const root = ref<{ key_prefix: string; is_revoked: boolean; last_used_at: string | null } | null>(
  null,
);
const loading = ref(true),
  error = ref("");
onMounted(async () => {
  try {
    root.value = (await getRootApiKey()).data;
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "读取服务凭证引用失败";
  } finally {
    loading.value = false;
  }
});
</script>
<template>
  <AppPanel as="section" class="p-6">
    <div class="mb-5 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h3 class="text-[15px] font-semibold">内部服务凭证引用</h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          服务身份与客户端身份分开管理，日常页面不提供 Root Key 明文或轮换。
        </p>
      </div>
      <AppBadge>只读引用</AppBadge>
    </div>
    <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
    <p v-if="loading" class="text-sm text-rx-muted">正在读取…</p>
    <dl
      v-else
      class="grid grid-cols-[88px_minmax(0,1fr)] gap-3 text-xs sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-3.5"
    >
      <dt class="text-rx-muted">内部 Root Key</dt>
      <dd class="m-0 [overflow-wrap:anywhere]">
        {{ root ? `${root.key_prefix}…` : "尚未配置" }}
      </dd>
      <dt class="text-rx-muted">状态</dt>
      <dd class="m-0 [overflow-wrap:anywhere]">
        {{ root ? (root.is_revoked ? "已撤销" : "已启用") : "—" }}
      </dd>
      <dt class="text-rx-muted">最近校验</dt>
      <dd class="m-0 [overflow-wrap:anywhere]">
        {{
          root?.last_used_at ? new Date(root.last_used_at).toLocaleString("zh-CN") : "暂无使用记录"
        }}
      </dd>
      <dt class="text-rx-muted">用途</dt>
      <dd class="m-0 [overflow-wrap:anywhere]">
        既有 MCP 到后端的服务调用。服务凭证有效不能证明客户端已鉴权。
      </dd>
    </dl>
    <div class="mt-6 pt-4 border-t border-rx-border">
      <RouterLink class="text-xs text-rx-primary" to="/system-credentials"
        >进入高级服务凭证维护 →</RouterLink
      >
      <p class="text-xs text-rx-muted mt-2">
        仅超级管理员可进入；沿用原有轮换确认与部署配置更新流程。
      </p>
    </div>
  </AppPanel>
</template>
