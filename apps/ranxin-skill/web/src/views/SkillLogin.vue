<script setup lang="ts">
import { KeyRound, Layers, LockKeyhole, ShieldCheck } from "@lucide/vue";
import { ref } from "vue";
import { login, message } from "@/api";
import type { UserDto } from "@/types/skill";

const emit = defineEmits<{ authenticated: [user: UserDto] }>();
const username = ref("");
const password = ref("");
const error = ref("");
const busy = ref(false);

async function submit() {
  if (busy.value) return;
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
  <main
    class="surface-grid relative grid min-h-[calc(100dvh-4rem)] place-items-center overflow-hidden px-4 py-12 sm:px-6"
  >
    <div
      class="pointer-events-none absolute -top-24 left-1/2 size-[32rem] -translate-x-1/2 rounded-full bg-accent/8 blur-3xl"
      aria-hidden="true"
    />

    <div
      class="surface-panel relative grid w-full max-w-[880px] overflow-hidden shadow-[0_24px_70px_-30px_rgb(31_44_59/28%)] md:grid-cols-[1.05fr_1fr]"
    >
      <section class="hero-deck relative hidden flex-col justify-between p-8 text-white md:flex">
        <div>
          <div class="flex items-center gap-2.5">
            <span
              class="grid size-10 place-items-center rounded-xl bg-white/10 text-cyan-300 ring-1 ring-white/15"
            >
              <Layers :size="21" />
            </span>
            <div>
              <p class="text-base font-semibold">Ranxin 技能库</p>
              <p class="font-mono text-[10px] tracking-widest text-cyan-200/70">SKILL ATLAS</p>
            </div>
          </div>

          <h1 class="mt-12 text-[28px] leading-9 font-bold tracking-tight">
            让每一次技能复用，<br>都有清晰的版本依据。
          </h1>
          <p class="mt-3 text-sm leading-6 text-indigo-100/75">
            集中管理 Agent 技能的草稿、不可变版本包与默认版本，支持一键复制使用指令给本机 Agent。
          </p>
        </div>

        <div class="space-y-3 text-xs text-indigo-100/75">
          <p class="flex items-center gap-2">
            <ShieldCheck :size="15" class="text-emerald-300" />
            登录与权限统一由 ranxin-control 校验
          </p>
          <p class="flex items-center gap-2">
            <LockKeyhole :size="15" class="text-cyan-300" />
            会话凭证通过安全 Cookie 传递，不在本地存储密钥
          </p>
        </div>
      </section>

      <form class="bg-surface p-6 sm:p-9" @submit.prevent="submit">
        <div class="md:hidden mb-6 flex items-center gap-2.5">
          <span class="grid size-9 place-items-center rounded-xl bg-accent text-accent-ink">
            <Layers :size="19" />
          </span>
          <span class="text-lg font-semibold">Ranxin 技能库</span>
        </div>

        <span class="grid size-10 place-items-center rounded-xl bg-accent-soft text-accent">
          <KeyRound :size="20" />
        </span>
        <h2 class="mt-4 text-2xl font-semibold tracking-tight">登录控制台</h2>
        <p class="mt-1.5 text-sm text-muted">使用 Control 账号进入技能管理面板。</p>

        <label class="mt-7 block text-sm font-medium text-ink">
          用户名
          <input
            v-model.trim="username"
            class="mt-2 w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 font-normal transition-colors focus:border-accent"
            placeholder="输入 Control 用户名"
            autocomplete="username"
            required
          >
        </label>
        <label class="mt-4 block text-sm font-medium text-ink">
          密码
          <input
            v-model="password"
            class="mt-2 w-full rounded-lg border border-line bg-canvas px-3.5 py-2.5 font-normal transition-colors focus:border-accent"
            type="password"
            placeholder="输入登录密码"
            autocomplete="current-password"
            required
          >
        </label>

        <p
          v-if="error"
          class="mt-4 rounded-lg border border-bad/20 bg-bad-soft px-3 py-2.5 text-sm text-bad"
          role="alert"
        >
          {{ error }}
        </p>

        <button
          type="submit"
          class="mt-6 w-full rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-ink shadow-sm transition-opacity hover:opacity-90"
          :disabled="busy"
        >
          {{ busy ? "正在验证身份…" : "登录技能库" }}
        </button>
        <p class="mt-4 text-center text-xs text-muted">
          Viewer 可浏览与下载发布包，编辑与发布按角色开放。
        </p>
      </form>
    </div>
  </main>
</template>
