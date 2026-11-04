<script setup lang="ts">
import { Boxes, Info, KeyRound, ListTree, Route } from "lucide-vue-next";
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { currentUser } from "@/auth";
import PageHeading from "@/components/base/PageHeading.vue";
import ApiKeyManagement from "@/components/mcp/ApiKeyManagement.vue";
import GovernancePanel from "@/components/mcp/GovernancePanel.vue";
import OAuthAuthorizations from "@/components/mcp/OAuthAuthorizations.vue";
import ServiceCredentialReferences from "@/components/mcp/ServiceCredentialReferences.vue";
import ServiceRegistry from "@/components/mcp/ServiceRegistry.vue";
import ToolDirectory from "@/components/mcp/ToolDirectory.vue";

const route = useRoute(),
  router = useRouter();
const tabs = [
  { id: "services", title: "服务注册", icon: Boxes },
  { id: "tools", title: "工具目录", icon: ListTree },
  { id: "sync", title: "目录同步", icon: Route },
  { id: "profiles", title: "工具组", icon: Boxes },
  { id: "calls", title: "调用记录", icon: ListTree },
  { id: "credentials", title: "访问凭证", icon: KeyRound },
  { id: "implementation", title: "实施说明", icon: Route },
];
const active = computed(() =>
  tabs.some((t) => t.id === route.query.tab) ? String(route.query.tab) : "services",
);
const canManage = computed(() => currentUser.value?.role === "super_admin");
const credentialTabs = computed(() =>
  canManage.value
    ? [
        { id: "keys", title: "客户端 API Key" },
        { id: "oauth", title: "我的 OAuth 授权" },
        { id: "service", title: "服务凭证引用" },
      ]
    : [{ id: "oauth", title: "我的 OAuth 授权" }],
);
const credential = computed(() =>
  credentialTabs.value.some((t) => t.id === route.query.credential)
    ? String(route.query.credential)
    : (credentialTabs.value[0]?.id ?? "oauth"),
);
function selectTab(tab: string) {
  router.replace({
    path: "/mcp",
    query: { tab, ...(tab === "credentials" ? { credential: credential.value } : {}) },
  });
}
function selectCredential(value: string) {
  router.replace({ path: "/mcp", query: { tab: "credentials", credential: value } });
}
</script>
<template>
  <div>
    <PageHeading />
    <div class="mcp-center-intro">
      <Boxes :size="22" />
      <div>
        <h3>统一目录，独立执行。</h3>
        <p>Control 管理注册与凭证，项目 Entry 保留实际 MCP 入口。</p>
      </div>
      <span class="badge ml-auto hidden sm:inline-flex">注册 · 授权 · 聚合</span>
    </div>
    <fieldset class="mcp-tabs" aria-label="MCP 中心页面">
      <button
        type="button"
        v-for="tab in tabs"
        :key="tab.id"
        :aria-pressed="active === tab.id"
        :class="{ active: active === tab.id }"
        @click="selectTab(tab.id)"
      >
        <component :is="tab.icon" :size="16" />{{ tab.title }}
      </button>
    </fieldset>
    <ServiceRegistry v-if="active === 'services'" /><ToolDirectory v-else-if="active === 'tools'" />
    <GovernancePanel
      v-else-if="active === 'sync' || active === 'profiles' || active === 'calls'"
      :mode="active"
    />
    <section v-else-if="active === 'credentials'">
      <fieldset class="flex flex-wrap gap-2 mb-5" aria-label="凭证类型">
        <button
          type="button"
          v-for="tab in credentialTabs"
          :key="tab.id"
          class="button"
          :class="{ 'button-primary': credential === tab.id }"
          :aria-pressed="credential === tab.id"
          @click="selectCredential(tab.id)"
        >
          {{ tab.title }}
        </button>
      </fieldset>
      <ApiKeyManagement v-if="canManage && credential === 'keys'" />
      <ServiceCredentialReferences v-else-if="canManage && credential === 'service'" />
      <OAuthAuthorizations v-else />
    </section>
    <section v-else class="panel p-6 md:p-8">
      <p class="eyebrow">CONTROL / RUNTIME / ENTRY</p>
      <h3 class="panel-title">注册、授权、执行各有边界。</h3>
      <div class="grid md:grid-cols-3 gap-4 mt-6">
        <article
          v-for="item in [
            {
              title: '01 / 控制面',
              text: '维护服务、工具策略、工具组、API Key 与 OAuth；每次请求计算授权交集。同步失败保留完整的上一份目录。',
            },
            {
              title: '02 / 独立 Runtime',
              text: '采集分页目录、聚合命名空间、转发调用、处理会话与 SSE。只持有短时委托，没有数据库、JWT 签名密钥或 Docker 权限。',
            },
            {
              title: '03 / 项目 Entry',
              text: '保持现有域名与 target Header。博客另支持 /mcp/doc 和 /mcp/photo 别名；实际执行由项目 MCP 与后端共同校验权限和操作者。',
            },
          ]"
          :key="item.title"
          class="border border-rx-border rounded-lg p-5"
        >
          <h4 class="text-sm font-medium">{{ item.title }}</h4>
          <p class="text-xs text-rx-muted leading-7 mt-3">{{ item.text }}</p>
        </article>
      </div>
      <div class="mcp-info">
        <Info :size="17" />
        <p>
          标准接入为 MCP Streamable HTTP 2025-03-26 / 2025-06-18 / 2025-11-25 的 tools
          能力。tools/search 可按需检索；不宣告 resources、prompts、sampling 或尚未实现的 2026
          协议能力。真实可用性取决于部署、同步和当前授权结果。
        </p>
      </div>
    </section>
  </div>
</template>
