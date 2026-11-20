<script setup lang="ts">
import { ref } from "vue";
import { login, message } from "@/api";
import type { UserDto } from "@/types/skill";

const emit = defineEmits<{ authenticated: [user: UserDto] }>();
const username = ref("");
const password = ref("");
const error = ref("");
const busy = ref(false);

async function submit() {
  busy.value = true;
  error.value = "";
  try {
    emit("authenticated", await login(username.value, password.value));
  } catch (reason) {
    error.value = message(reason);
  } finally {
    password.value = "";
    busy.value = false;
  }
}
</script>

<template>
  <main class="mx-auto grid min-h-screen max-w-lg place-items-center px-5 py-12">
    <form
      class="grid w-full gap-5 rounded-2xl border border-line bg-white p-8"
      @submit.prevent="submit"
    >
      <div>
        <h1 class="text-3xl font-bold">Ranxin 技能库</h1>
        <p class="mt-2 text-sm text-copy">使用 Control 账号登录。</p>
      </div>
      <label class="grid gap-1.5 text-sm font-medium">
        用户名
        <input
          v-model.trim="username"
          class="rounded-lg border border-line px-3 py-2.5"
          autocomplete="username"
          required
        >
      </label>
      <label class="grid gap-1.5 text-sm font-medium">
        密码
        <input
          v-model="password"
          class="rounded-lg border border-line px-3 py-2.5"
          type="password"
          autocomplete="current-password"
          required
        >
      </label>
      <p v-if="error" class="text-sm text-warn" role="alert">{{ error }}</p>
      <button
        type="submit"
        class="rounded-lg bg-moss px-4 py-2.5 font-semibold text-white"
        :disabled="busy"
      >
        {{ busy ? "登录中…" : "登录" }}
      </button>
    </form>
  </main>
</template>
