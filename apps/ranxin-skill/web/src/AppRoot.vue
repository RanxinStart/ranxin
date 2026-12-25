<script setup lang="ts">
import { CircleAlert, Layers, RefreshCw } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { useAsyncState, useDark, useToggle } from "@vueuse/core";
import { currentUser, logout, message, unauthorized } from "@/api";
import AppShellHeader from "@/components/layout/AppShellHeader.vue";
import type { UserDto } from "@/types/skill";
import SkillLibrary from "@/views/SkillLibrary.vue";
import SkillLogin from "@/views/SkillLogin.vue";

const isDark = useDark({ selector: "html", storageKey: "ranxin-skill-theme" });
const toggleDark = useToggle(isDark);

const {
  state: user,
  isLoading,
  error,
  execute,
} = useAsyncState(
  async () => {
    try {
      return await currentUser();
    } catch (reason) {
      if (unauthorized(reason)) return null;
      throw reason;
    }
  },
  null as UserDto | null,
  { resetOnExecute: false },
);

const {
  execute: signOut,
  isLoading: signingOut,
  error: logoutError,
} = useAsyncState(
  async () => {
    try {
      await logout();
    } catch (reason) {
      if (!unauthorized(reason)) throw reason;
    }
    user.value = null;
  },
  undefined,
  { immediate: false },
);

function setUser(value: UserDto | null) {
  user.value = value;
}
</script>

<template>
  <FunctionGenView />

  <div v-if="isLoading" class="grid min-h-screen place-items-center px-4" role="status">
    <div class="surface-panel flex flex-col items-center px-10 py-9 text-center">
      <span
        class="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-500 text-white"
      >
        <Layers :size="24" />
      </span>
      <p class="mt-4 flex items-center gap-2 text-sm font-medium text-ink">
        <RefreshCw :size="14" class="animate-spin text-accent" />
        正在核对登录会话…
      </p>
      <p class="mt-1.5 text-xs text-muted">连接 Ranxin Control 认证中心</p>
    </div>
  </div>

  <main v-else-if="error" class="grid min-h-screen place-items-center px-4 py-12">
    <div class="surface-panel max-w-md p-7 text-center">
      <span class="mx-auto grid size-11 place-items-center rounded-xl bg-bad-soft text-bad">
        <CircleAlert :size="22" />
      </span>
      <h1 class="mt-4 text-lg font-semibold">暂时无法连接技能服务</h1>
      <p role="alert" class="mt-2 text-sm leading-6 text-muted">{{ message(error) }}</p>
      <button
        type="button"
        class="btn-primary mt-5 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold"
        @click="execute()"
      >
        <RefreshCw :size="14" />
        重新连接
      </button>
    </div>
  </main>

  <template v-else>
    <AppShellHeader
      v-if="user"
      :user="user"
      :dark="isDark"
      :signing-out="signingOut"
      @toggle-theme="toggleDark()"
      @logout="signOut()"
    />
    <div
      v-if="user && logoutError"
      class="mx-auto mt-4 max-w-3xl px-4 text-sm text-bad"
      role="alert"
    >
      退出登录失败：{{ message(logoutError) }}
    </div>
    <SkillLogin v-if="!user" @authenticated="setUser" />
    <SkillLibrary v-else :user="user" @session-expired="setUser(null)" />
  </template>
</template>
