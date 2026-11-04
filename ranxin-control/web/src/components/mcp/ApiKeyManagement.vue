<script setup lang="ts">
import { Plus, RefreshCw } from "lucide-vue-next";
import AppButton from "@/components/base/AppButton.vue";
import AppPanel from "@/components/base/AppPanel.vue";
import { useApiKeyManagement } from "@/composables/useApiKeyManagement";
import ClientKeyPopup from "@/popup/credentials/ClientKeyPopup.vue";
import KeyRevealPopup from "@/popup/credentials/KeyRevealPopup.vue";
import KeyRevocationPopup from "@/popup/credentials/KeyRevocationPopup.vue";
import McpConnectionPopup from "@/popup/credentials/McpConnectionPopup.vue";
import RootKeyRotationPopup from "@/popup/credentials/RootKeyRotationPopup.vue";
import ClientKeyList from "./ClientKeyList.vue";
import ServiceKeyPanel from "./ServiceKeyPanel.vue";

const props = withDefaults(defineProps<{ mode?: "client" | "service" }>(), { mode: "client" });
const model = useApiKeyManagement(props);
const { error, openCreate, refreshAll } = model;
</script>

<template>
  <ClientKeyPopup :model="model" />
  <div>
    <div class="flex items-center justify-between mb-6">
      <div>
        <h3 class="text-[15px] font-semibold">
          {{ mode === "service" ? "内部服务凭证" : "客户端 API Key" }}
        </h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          {{
            mode === "service"
              ? "高权限维护操作，轮换会影响服务间调用。"
              : "新 Key 限定资源、target、scope 与有效期；旧 Key 明确标记为兼容模式。"
          }}
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="refreshAll"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          v-if="mode === 'client'"
          @click="openCreate"
        >
          <Plus class="w-4 h-4" />
          新建 API Key
        </button>
      </div>
    </div>

    <AppPanel
      v-if="mode === 'client'"
      class="flex flex-wrap items-center justify-between gap-4 p-5 mb-6"
    >
      <div>
        <h3 class="text-sm font-medium">连接 ChatGPT</h3>
        <p class="!mt-1 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          选择 OAuth 登录并授权，无需填写 API Key。支持自定义请求头的客户端仍可使用下方密钥。
        </p>
      </div>
      <AppButton as="RouterLink" to="/oauth">管理 MCP 授权</AppButton>
    </AppPanel>
    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>

    <!-- 内部 Root Key 独立卡片（不出现在下方客户端列表） -->
    <ServiceKeyPanel :model="model" :mode="mode" />

    <ClientKeyList :model="model" :mode="mode" />

    <!-- 新建弹窗 -->

    <!-- 查看 Key（回显）弹窗 -->
    <KeyRevealPopup :model="model" />

    <!-- MCP 接入示例弹窗 -->
    <McpConnectionPopup :model="model" />

    <!-- 吊销确认弹窗 -->
    <KeyRevocationPopup :model="model" />

    <!-- 轮换 Root Key 确认 -->
    <RootKeyRotationPopup :model="model" />

    <!-- 轮换成功：新明文一次性展示 -->
  </div>
</template>
