<script setup lang="ts">
import { KeyRound, LoaderCircle } from "@lucide/vue";
import axios from "axios";
import { onBeforeUnmount, reactive, ref } from "vue";
import { isEmbeddedLogin, login } from "./useAuth";

const embedded = isEmbeddedLogin();
const independentPage = window.location.href;
const cancel = new AbortController();
const form = reactive({ username: "", password: "" });
const busy = ref(false);
const error = ref("");

onBeforeUnmount(() => cancel.abort());

async function submit() {
  if (busy.value || embedded) return;
  if (!form.username.trim() || !form.password) {
    error.value = "请输入用户名与密码";
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    await login(form.username.trim(), form.password, cancel.signal);
  } catch (cause) {
    if (cancel.signal.aborted) return;
    const detail = axios.isAxiosError<{ error?: string }>(cause)
      ? cause.response?.data?.error
      : undefined;
    error.value = detail || (cause instanceof Error ? cause.message : "登录失败，请稍后重试");
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <section class="w-[min(28rem,90vw)] rounded-2xl bg-paper px-6 py-7 text-ink shadow-glass">
    <div class="w-9 rounded-lg bg-paper-soft p-2 text-gold" aria-hidden="true">
      <KeyRound class="size-5" />
    </div>
    <h2 id="tools-login-title" class="mt-3 text-lg font-semibold">登录 Ranxin Tools</h2>
    <p class="mt-1.5 text-sm leading-5 text-ink-dim">
      登录不会自动执行刚才的操作，请登录后重新点击。
    </p>

    <p v-if="embedded" class="mt-5 rounded-lg border border-gold-line px-3 py-2 text-sm">
      内嵌页面不接收密码。
      <a
        :href="independentPage"
        target="_blank"
        rel="noopener noreferrer"
        class="font-semibold underline"
      >
        在独立页面打开
      </a>
    </p>
    <form v-else class="mt-5 space-y-3" @submit.prevent="submit">
      <label class="block text-sm">
        <span class="font-medium">用户名</span>
        <input
          v-model="form.username"
          class="mt-1 w-full rounded-lg border border-gold-line bg-paper-soft px-3 py-2 focus:border-gold"
          autocomplete="username"
          :disabled="busy"
        >
      </label>
      <label class="block text-sm">
        <span class="font-medium">密码</span>
        <input
          v-model="form.password"
          type="password"
          class="mt-1 w-full rounded-lg border border-gold-line bg-paper-soft px-3 py-2 focus:border-gold"
          autocomplete="current-password"
          :disabled="busy"
        >
      </label>
      <p
        v-if="error"
        role="alert"
        class="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-700"
      >
        {{ error }}
      </p>
      <button
        type="submit"
        class="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        :disabled="busy"
      >
        <LoaderCircle v-if="busy" class="size-4 animate-spin" />
        {{ busy ? "登录中…" : "登录" }}
      </button>
    </form>
  </section>
</template>
