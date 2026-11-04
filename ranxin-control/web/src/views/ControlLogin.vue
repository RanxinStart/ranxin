<script setup lang="ts">
import { ArrowRight, Layers3, Moon, ShieldCheck, Sun } from "lucide-vue-next";
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { login } from "@/api";
import { checkAuth } from "@/auth";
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
    else await router.replace("/dashboard");
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "登录失败";
  } finally {
    loading.value = false;
  }
}
</script>
<template>
  <div class="standalone-page">
    <div class="auth-layout">
      <section class="auth-intro">
        <div>
          <span class="brand-mark mb-8"><Layers3 :size="24" /></span>
          <p class="eyebrow">RANXIN / CONTROL PLANE</p>
          <h1>让服务有序，<br>让访问可控。</h1>
          <p class="page-description mt-5">一个统一的控制面，连接项目、运行管理与身份授权。</p>
        </div>
        <div>
          <div class="relation-line">
            <span class="relation-node">统一身份</span><ArrowRight :size="16" />
            <span class="relation-node">访问授权</span>
          </div>
          <p class="text-xs text-rx-muted mt-4 flex items-center gap-2">
            <ShieldCheck :size="14" />
            使用 control 账号登录
          </p>
        </div>
      </section>
      <section class="auth-form">
        <p class="eyebrow">欢迎回来</p>
        <h2>{{ route.query.next ? "登录以继续授权" : "登录控制台" }}</h2>
        <p class="page-description">使用你的账号，进入 Ranxin 工作空间。</p>
        <div v-if="error" class="notice" role="alert">{{ error }}</div>
        <form @submit.prevent="submit">
          <label class="field" for="username"
            >账号<input
              id="username"
              v-model="username"
              required
              autocomplete="username"
              placeholder="输入账号"
              :disabled="loading"
            ></label
          >
          <label class="field" for="password"
            >密码<input
              id="password"
              v-model="password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="输入密码"
              :disabled="loading"
            ></label
          >
          <button type="submit" class="button button-primary w-full mt-7" :disabled="loading">
            {{ loading ? "正在登录…" : "登录并继续" }}<ArrowRight :size="16" />
          </button>
        </form>
        <div class="auth-footer">
          <span>control.ranxin.cc</span
          ><button
            type="button"
            class="icon-button"
            :aria-label="theme === 'light' ? '切换深色主题' : '切换浅色主题'"
            @click="toggleTheme"
          >
            <Moon v-if="theme === 'light'" :size="17" /><Sun v-else :size="17" />
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
