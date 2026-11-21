<script setup lang="ts">
import { LibraryBig, LogOut } from "@lucide/vue";
import { FunctionGenView } from "@stardev/fn-component-gen";
import { useAsyncState } from "@vueuse/core";
import { currentUser, logout, message, unauthorized } from "@/api";
import type { UserDto } from "@/types/skill";
import SkillLibrary from "@/views/SkillLibrary.vue";
import SkillLogin from "@/views/SkillLogin.vue";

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
const { execute: signOut, error: logoutError } = useAsyncState(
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
  <p v-if="isLoading" class="mx-auto mt-12 max-w-6xl px-5" role="status">正在核对会话…</p>
  <main v-else-if="error" class="mx-auto mt-12 max-w-xl px-5">
    <p role="alert" class="text-warn">{{ message(error) }}</p>
    <button type="button" class="mt-4 rounded-lg border border-line px-4 py-2" @click="execute()">
      重试
    </button>
  </main>
  <SkillLogin v-else-if="!user" @authenticated="setUser" />
  <template v-else>
    <header class="border-b-2 border-line bg-cream">
      <div class="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3">
        <div class="flex items-center gap-2 font-semibold">
          <span class="rounded-xl border-2 border-line bg-leaf p-1.5"
            ><LibraryBig :size="20" /></span
          >
          燃芯技能库
        </div>
        <div class="flex items-center gap-3 text-sm text-copy">
          <span>{{ user.sub }}</span>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-white px-2.5 py-1.5"
            @click="signOut()"
          >
            <LogOut :size="15" />
            退出
          </button>
        </div>
      </div>
    </header>
    <p v-if="logoutError" class="mx-auto mt-3 max-w-6xl px-5 text-warn" role="alert">
      {{ message(logoutError) }}
    </p>
    <SkillLibrary :user="user" @session-expired="setUser(null)" />
  </template>
</template>
