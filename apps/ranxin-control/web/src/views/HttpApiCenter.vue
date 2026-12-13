<script setup lang="ts">
import { ArrowUpRight, RefreshCw } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { getHttpAgentCatalog, getHttpAgentSignerAudit, refreshHttpAgentCatalog } from "@/api";
import { currentUser } from "@/auth";
import AppBadge from "@/components/base/AppBadge.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import PageHeading from "@/components/base/PageHeading.vue";
import HttpAgentDirectory from "@/components/http-agent/HttpAgentDirectory.vue";
import type { AuditLogDto } from "@/types/audit";
import type { HttpAgentServiceDto } from "@/types/http-agent";
import SignerPanel from "@/views/SignerPanel.vue";

const route = useRoute();
const router = useRouter();
const canManage = computed(() => currentUser.value?.role === "super_admin");
const tabs = computed(() => [
  { id: "services", label: "服务与同步" },
  { id: "tools", label: "能力目录" },
  ...(canManage.value
    ? [
        { id: "signers", label: "签名者" },
        { id: "audit", label: "授权审计" },
      ]
    : []),
  { id: "connect", label: "接入方式" },
]);
const active = computed(
  () => tabs.value.find((tab) => tab.id === route.query.tab)?.id ?? "services",
);
const services = ref<HttpAgentServiceDto[]>([]);
const audit = ref<AuditLogDto[]>([]);
const loading = ref(false);
const auditLoading = ref(false);
const error = ref("");
const auditError = ref("");
const displayDate = (value: string | null) =>
  value ? new Date(value).toLocaleString("zh-CN") : "—";

async function loadCatalog(force = false) {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const result = await (force ? refreshHttpAgentCatalog() : getHttpAgentCatalog());
    services.value = result.data;
  } catch (reason: unknown) {
    error.value = reason instanceof Error ? reason.message : "目录加载失败";
  } finally {
    loading.value = false;
  }
}

async function loadAudit() {
  if (auditLoading.value || !canManage.value) return;
  auditLoading.value = true;
  auditError.value = "";
  try {
    audit.value = (await getHttpAgentSignerAudit()).data;
  } catch (reason: unknown) {
    auditError.value = reason instanceof Error ? reason.message : "审计记录加载失败";
  } finally {
    auditLoading.value = false;
  }
}

watch(
  active,
  (tab) => {
    if (tab === "services" || tab === "tools") void loadCatalog();
    if (tab === "audit") void loadAudit();
  },
  { immediate: true },
);
</script>

<template>
  <section>
    <PageHeading />
    <fieldset
      class="mb-5 flex gap-5 overflow-x-auto border-b border-rx-border"
      aria-label="HTTP API 管理"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        :aria-pressed="active === tab.id"
        class="whitespace-nowrap border-b-2 px-1 pb-3 text-sm"
        :class="
          active === tab.id
            ? 'border-b-rx-primary font-semibold text-rx-primary'
            : 'border-b-transparent text-rx-muted'
        "
        @click="router.replace({ query: { tab: tab.id } })"
      >
        {{ tab.label }}
      </button>
    </fieldset>

    <template v-if="active === 'services' || active === 'tools'">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-rx-muted" aria-live="polite">
          {{
            loading
              ? "正在读取 OpenAPI…"
              : `${services.filter((service) => !service.error).length} / ${services.length} 个服务的 OpenAPI 可达`
          }}
        </p>
        <AppButton size="sm" :disabled="loading" @click="loadCatalog(canManage)">
          <RefreshCw class="h-4 w-4" aria-hidden="true" />
          {{ canManage ? "立即同步" : "刷新目录" }}
        </AppButton>
      </div>
      <AppNotice v-if="error">{{ error }}</AppNotice>
      <div
        v-if="active === 'services'"
        class="overflow-x-auto rounded-xl border border-rx-border bg-rx-panel"
      >
        <table class="w-full text-left text-sm">
          <thead class="border-b border-rx-border bg-rx-bg text-rx-muted">
            <tr>
              <th scope="col" class="px-4 py-3 font-medium">服务</th>
              <th scope="col" class="px-4 py-3 font-medium">目录状态</th>
              <th scope="col" class="px-4 py-3 font-medium">版本 / 能力</th>
              <th scope="col" class="px-4 py-3 font-medium">同步时间</th>
              <th scope="col" class="px-4 py-3 font-medium">描述</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="service in services"
              :key="service.id"
              class="border-b border-rx-border last:border-0"
            >
              <th scope="row" class="px-4 py-3 font-medium">
                {{ service.name }}
                <code class="block whitespace-nowrap text-xs text-rx-muted">{{
                  service.namespace
                }}</code>
              </th>
              <td class="px-4 py-3">
                <AppBadge>{{
                  service.error ? (service.synced_at ? "已缓存" : "不可达") : "可达"
                }}</AppBadge>
                <span v-if="service.error" class="mt-1 block text-xs text-rx-danger">{{
                  service.error
                }}</span>
              </td>
              <td class="px-4 py-3">
                {{ service.version ?? "—" }} / {{ service.operations.length }}
              </td>
              <td class="whitespace-nowrap px-4 py-3 text-xs text-rx-muted">
                <span class="block">探测 {{ displayDate(service.checked_at) }}</span>
                <span class="block">成功 {{ displayDate(service.synced_at) }}</span>
              </td>
              <td class="px-4 py-3">
                <a
                  :href="service.openapi_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center gap-1 text-rx-primary hover:underline"
                >
                  OpenAPI <ArrowUpRight class="h-4 w-4" aria-hidden="true" />
                </a>
              </td>
            </tr>
            <tr v-if="!services.length">
              <td colspan="5" class="px-4 py-3 text-rx-muted">暂无服务状态。</td>
            </tr>
          </tbody>
        </table>
      </div>
      <HttpAgentDirectory v-else :services="services" />
    </template>

    <SignerPanel v-else-if="active === 'signers' && canManage" />

    <section v-else-if="active === 'audit' && canManage">
      <div class="mb-4 flex items-center justify-between gap-3">
        <p class="text-sm text-rx-muted">最近 100 条签名者登记、认领、启用和变更记录。</p>
        <AppButton size="sm" :disabled="auditLoading" @click="loadAudit">刷新记录</AppButton>
      </div>
      <AppNotice v-if="auditError">{{ auditError }}</AppNotice>
      <div class="overflow-x-auto rounded-xl border border-rx-border bg-rx-panel">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-rx-border bg-rx-bg text-rx-muted">
            <tr>
              <th scope="col" class="px-4 py-3 font-medium">时间</th>
              <th scope="col" class="px-4 py-3 font-medium">动作</th>
              <th scope="col" class="px-4 py-3 font-medium">签名者</th>
              <th scope="col" class="px-4 py-3 font-medium">操作者</th>
              <th scope="col" class="px-4 py-3 font-medium">结果</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="entry in audit"
              :key="entry.id"
              class="border-b border-rx-border last:border-0"
            >
              <td class="whitespace-nowrap px-4 py-3">{{ displayDate(entry.created_at) }}</td>
              <td class="px-4 py-3 font-mono text-xs">{{ entry.action }}</td>
              <td class="px-4 py-3 font-mono text-xs">{{ entry.target_id }}</td>
              <td class="px-4 py-3">{{ entry.operator ?? "—" }}</td>
              <td class="px-4 py-3">{{ entry.success ? "成功" : "失败" }}</td>
            </tr>
            <tr v-if="!audit.length">
              <td colspan="5" class="px-4 py-3 text-rx-muted">
                {{ auditLoading ? "加载中…" : "暂无记录。" }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else class="rounded-xl border border-rx-border bg-rx-panel p-5">
      <h3 class="text-base font-semibold">统一 SSH 签名</h3>
      <p class="mt-2 text-sm text-rx-muted">
        在 Control 认领并启用本机身份后，通过 ranxin-skill
        调用三个服务。读取要求有效签名，写操作还需要管理员权限。
      </p>
      <pre
        class="mt-4 overflow-auto rounded-lg bg-rx-bg p-3 text-xs"
      ><code>./scripts/agent-call.sh --service memory --list
./scripts/agent-call.sh --service memory list_memories '{}'
./scripts/agent-call.sh --service blog list_documents '{}'</code></pre>
    </section>
  </section>
</template>
