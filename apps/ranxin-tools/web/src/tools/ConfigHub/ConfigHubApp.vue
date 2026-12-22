<script setup lang="ts">
import {
  isAuthenticated,
  isEmbeddedLogin,
  privateDraftOwner,
  requestWriteLogin,
  sessionVersion,
} from "@/auth/useAuth";
import ConfigHubWorkspace from "./ConfigHubWorkspace.vue";

const embedded = isEmbeddedLogin();
const independentPage = window.location.href;
</script>

<template>
  <div class="h-full w-full">
    <section
      v-if="embedded || !isAuthenticated"
      class="grid min-h-[16rem] place-items-center px-6 py-8 text-center text-ink"
    >
      <div class="max-w-xs space-y-3">
        <h2 class="text-lg font-semibold">ConfigHub</h2>
        <p class="text-sm text-ink-dim">登录后管理配置、历史版本与访问 Token。</p>
        <a
          v-if="embedded"
          :href="independentPage"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block rounded-lg border border-gold-line px-4 py-2 text-sm font-semibold"
          >在独立页面打开</a
        >
        <button
          v-else
          type="button"
          class="rounded-lg border border-gold-line px-4 py-2 text-sm font-semibold"
          @click="requestWriteLogin"
        >
          登录
        </button>
      </div>
    </section>
    <!-- 过期时隐藏私有界面；只保留给同一账号。切换账号或手动退出会销毁旧界面。 -->
    <KeepAlive v-if="!embedded" :key="privateDraftOwner || sessionVersion">
      <ConfigHubWorkspace v-if="isAuthenticated" />
    </KeepAlive>
  </div>
</template>
