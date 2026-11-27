<script setup lang="ts">
import { ArrowRight, Layers3, Moon, ShieldCheck, Sun } from "@lucide/vue";
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { login } from "@/api";
import { checkAuth } from "@/auth";
import AppBrandMark from "@/components/base/AppBrandMark.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppIconButton from "@/components/base/AppIconButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AuthShell from "@/components/base/AuthShell.vue";
import { useTheme } from "@/composables/useTheme";

const route = useRoute();
const router = useRouter();
const { theme, toggleTheme } = useTheme();
const username = ref("");
const password = ref("");
const error = ref("");
const loading = ref(false);
async function submit() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    await login(username.value.trim(), password.value);
    password.value = "";
    if (!(await checkAuth())) throw new Error("登录状态验证失败，请重试");
    const next = typeof route.query.next === "string" ? route.query.next : "";
    if (next.startsWith("/oauth/authorize?") || next.startsWith("/oauth/approve?"))
      window.location.assign(next);
    else if (next.startsWith("/") && !next.startsWith("//")) await router.replace(next);
    else await router.replace("/dashboard");
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>
<template>
  <AuthShell>
    <template #intro>
      <div>
        <AppBrandMark size="lg" class="mb-8"><Layers3 :size="24" /></AppBrandMark>
        <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
          RANXIN / CONTROL PLANE
        </p>
        <h1 class="text-[27px] font-semibold leading-[1.4] tracking-[-1.4px] md:text-4xl">
          让服务有序，<br>让访问可控。
        </h1>
        <p class="mt-5 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
          一个统一的控制面，连接项目、运行管理与身份授权。
        </p>
      </div>
      <div>
        <div class="flex items-center gap-2 text-xs text-rx-muted">
          <span
            class="flex-1 rounded-[10px] border border-rx-border bg-rx-panel px-4 py-3 text-center"
            >统一身份</span
          ><ArrowRight :size="16" />
          <span
            class="flex-1 rounded-[10px] border border-rx-border bg-rx-panel px-4 py-3 text-center"
            >访问授权</span
          >
        </div>
        <p class="mt-4 flex items-center gap-2 text-xs text-rx-muted">
          <ShieldCheck :size="14" />
          使用 control 账号登录
        </p>
      </div>
    </template>
    <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">欢迎回来</p>
    <h2 class="text-[25px] font-semibold tracking-[-0.6px]">
      {{ route.query.next ? "登录以继续授权" : "登录控制台" }}
    </h2>
    <p class="mt-2.5 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
      使用你的账号，进入 Ranxin 工作空间。
    </p>
    <AppNotice v-if="error" role="alert">{{ error }}</AppNotice>
    <form @submit.prevent="submit">
      <label class="mt-5 flex flex-col gap-2 text-xs" for="username"
        >账号<input
          id="username"
          v-model="username"
          required
          autocomplete="username"
          placeholder="输入账号"
          :disabled="loading"
          class="w-full rounded-lg border border-rx-border bg-rx-bg px-3.5 py-2.5"
        ></label
      >
      <label class="mt-5 flex flex-col gap-2 text-xs" for="password"
        >密码<input
          id="password"
          v-model="password"
          type="password"
          required
          autocomplete="current-password"
          placeholder="输入密码"
          :disabled="loading"
          class="w-full rounded-lg border border-rx-border bg-rx-bg px-3.5 py-2.5"
        ></label
      >
      <AppButton type="submit" variant="primary" class="mt-7 w-full" :disabled="loading">
        {{ loading ? "正在登录…" : "登录并继续" }}<ArrowRight :size="16" />
      </AppButton>
    </form>
    <div
      class="mt-7 flex items-center justify-between border-t border-rx-border pt-5 text-[11px] text-rx-muted"
    >
      <span>control.ranxin.cc</span
      ><AppIconButton
        :label="theme === 'light' ? '切换深色主题' : '切换浅色主题'"
        @click="toggleTheme"
      >
        <Moon v-if="theme === 'light'" :size="17" /><Sun v-else :size="17" />
      </AppIconButton>
    </div>
  </AuthShell>
</template>
