<script setup lang="ts">
import { KeyRound, LoaderCircle, LockKeyhole, UserRound } from "@lucide/vue";
import { reactive, ref } from "vue";
import { login } from "@/auth/useAuth";
import { errorMessage } from "./api";

const form = reactive({ username: "", password: "" });
const busy = ref(false);
const error = ref("");

async function submit() {
  if (!form.username.trim() || !form.password) {
    error.value = "请输入用户名与密码";
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    await login(form.username.trim(), form.password);
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div
    class="relative flex h-full min-h-[420px] w-full items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-white to-indigo-50/70 px-6 py-10"
  >
    <div
      class="pointer-events-none absolute -right-24 -top-28 h-80 w-80 rounded-full bg-indigo-200/50 blur-3xl"
    />
    <div
      class="pointer-events-none absolute -bottom-28 -left-20 h-96 w-96 rounded-full bg-sky-200/45 blur-3xl"
    />

    <div
      class="relative w-full max-w-sm rounded-[28px] border border-white/80 bg-white/75 px-8 py-9 shadow-[0_24px_70px_rgba(30,41,59,0.14)] backdrop-blur-2xl"
    >
      <div
        class="mx-auto grid h-16 w-16 place-items-center rounded-[22px] bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-500/25"
      >
        <KeyRound class="h-8 w-8" :stroke-width="1.8" />
      </div>
      <h1 class="mt-5 text-center text-xl font-semibold tracking-tight text-slate-800">
        ConfigHub
      </h1>
      <p class="mt-1.5 text-center text-xs leading-relaxed text-slate-500">
        使用 ranxin-control 账号登录<br>管理配置、版本与访问 Token
      </p>

      <form class="mt-7 space-y-4" @submit.prevent="submit">
        <label class="block">
          <span class="mb-1.5 block text-[11px] font-medium text-slate-500">用户名</span>
          <span
            class="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100"
          >
            <UserRound class="h-4 w-4 shrink-0 text-slate-400" :stroke-width="2" />
            <input
              v-model="form.username"
              class="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
              placeholder="用户名"
              autocomplete="username"
              :disabled="busy"
            >
          </span>
        </label>

        <label class="block">
          <span class="mb-1.5 block text-[11px] font-medium text-slate-500">密码</span>
          <span
            class="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-white/85 px-4 py-3 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-100"
          >
            <LockKeyhole class="h-4 w-4 shrink-0 text-slate-400" :stroke-width="2" />
            <input
              v-model="form.password"
              type="password"
              class="min-w-0 flex-1 bg-transparent text-sm text-slate-800 outline-none placeholder:text-slate-400"
              placeholder="密码"
              autocomplete="current-password"
              :disabled="busy"
              @keyup.enter="submit"
            >
          </span>
        </label>

        <button
          type="submit"
          class="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-800 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-slate-900/15 transition hover:bg-slate-700 disabled:opacity-60"
          :disabled="busy"
        >
          <LoaderCircle v-if="busy" class="h-4 w-4 animate-spin" />
          {{ busy ? "登录中…" : "登录" }}
        </button>

        <p
          v-if="error"
          class="rounded-xl bg-rose-500/10 px-3 py-2 text-center text-xs text-rose-600"
        >
          {{ error }}
        </p>
      </form>
    </div>
  </div>
</template>
