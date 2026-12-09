<script setup lang="ts">
import { KeyRound, ShieldCheck } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { activateSigner, claimSigner, getSignerClaim } from "@/api";
import { currentUser } from "@/auth";
import AppButton from "@/components/base/AppButton.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import AppPanel from "@/components/base/AppPanel.vue";
import PageHeading from "@/components/base/PageHeading.vue";
import type { SignerClaimDto } from "@/types/signers";

const route = useRoute();
const router = useRouter();
const keyid = computed(() => (typeof route.query.name === "string" ? route.query.name : ""));
const claim = ref<SignerClaimDto | null>(null);
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const done = ref(false);

const roleLabel = computed(() => {
  const role = currentUser.value?.role;
  if (role === "super_admin") return "超级管理员";
  if (role === "admin") return "管理员";
  return "普通用户";
});
const canWrite = computed(
  () => currentUser.value?.role === "admin" || currentUser.value?.role === "super_admin",
);

function date(value: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("zh-CN");
}

function deviceText(value: Record<string, string> | null) {
  if (!value) return "未提供";
  return Object.entries(value)
    .map(([key, item]) => `${key}: ${item}`)
    .join(" · ");
}

async function load() {
  if (!keyid.value) {
    error.value = "认领链接缺少 name 参数";
    loading.value = false;
    return;
  }
  loading.value = true;
  error.value = "";
  try {
    const result = await getSignerClaim(keyid.value);
    claim.value = result.data;
    if (claim.value.status === "expired") {
      error.value = "认领链接已过期，请让 Agent 重新注册";
      claim.value = null;
    } else if (claim.value.status === "claimed") {
      if (!claim.value.claimed_by_me) {
        error.value = "该密钥已被其他用户认领";
        claim.value = null;
      } else if (claim.value.signer_enabled) {
        done.value = true;
      }
    } else {
      await claimNow();
    }
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "读取认领信息失败";
  } finally {
    loading.value = false;
  }
}

async function claimNow() {
  busy.value = true;
  try {
    await claimSigner(keyid.value);
    const result = await getSignerClaim(keyid.value);
    claim.value = result.data;
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "认领失败";
    claim.value = null;
  } finally {
    busy.value = false;
  }
}

async function confirm() {
  const signerId = claim.value?.signer_id;
  if (!signerId) {
    error.value = "认领记录缺少签名者 ID";
    return;
  }
  busy.value = true;
  error.value = "";
  try {
    await activateSigner(signerId);
    done.value = true;
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : "启用失败";
  } finally {
    busy.value = false;
  }
}

function later() {
  if (currentUser.value?.role === "super_admin") {
    router.push({ path: "/http-api", query: { tab: "signers" } });
  } else {
    router.push("/dashboard");
  }
}

onMounted(load);
</script>

<template>
  <div>
    <PageHeading
      title="认领签名者"
      description="把本机 Agent 的密钥绑定到你的账号；确认后该密钥才能调用 Agent 接口。"
    />

    <div v-if="loading" class="text-sm text-rx-muted">正在读取认领信息…</div>

    <AppNotice v-else-if="error && !claim" role="alert">{{ error }}</AppNotice>

    <div v-else-if="done" class="max-w-2xl">
      <AppPanel class="p-6">
        <div class="flex items-start gap-3">
          <ShieldCheck class="mt-0.5 h-5 w-5 text-rx-success" />
          <div>
            <h2 class="text-lg font-semibold text-rx-text">已启用</h2>
            <p class="mt-1 text-sm text-rx-muted">
              这把密钥已经绑定到你的账号，Agent 可以重新发起调用了。
            </p>
          </div>
        </div>
        <dl class="mt-6 grid gap-3 text-sm">
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">Principal</dt>
            <dd class="font-mono break-all">{{ claim?.principal }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">权限</dt>
            <dd>{{ canWrite ? "可读可写（按当前角色）" : "只读（按当前角色）" }}</dd>
          </div>
        </dl>
        <AppButton class="mt-6" variant="primary" @click="later">完成</AppButton>
      </AppPanel>
    </div>

    <div
      v-else-if="claim"
      class="fixed inset-0 z-50 flex items-center justify-center bg-rx-bg/70 p-4"
    >
      <AppPanel
        class="max-h-[90vh] w-full max-w-xl overflow-y-auto p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-title"
      >
        <div class="flex items-start gap-3">
          <KeyRound class="mt-0.5 h-5 w-5 text-rx-primary" />
          <div>
            <h2 id="claim-title" class="text-lg font-semibold text-rx-text">确认启用这把密钥</h2>
            <p class="mt-1 text-sm text-rx-muted">
              第一步已把密钥绑定到你的账号，即使认领链接过期也不会丢失；这一步只是启用。
            </p>
          </div>
        </div>

        <dl class="mt-6 grid gap-3 text-sm">
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">Principal</dt>
            <dd class="font-mono break-all">{{ claim.principal }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">公钥</dt>
            <dd class="font-mono break-all text-xs">
              {{ claim.public_key ? claim.public_key.slice(0, 72) + "…" : "已过期" }}
            </dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">请求来源</dt>
            <dd>{{ claim.ip_address || "未知" }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">客户端</dt>
            <dd class="break-all text-rx-muted">{{ claim.user_agent || "未提供" }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">设备信息</dt>
            <dd class="break-all text-rx-muted">{{ deviceText(claim.device) }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">登记时间</dt>
            <dd class="text-rx-muted">{{ date(claim.created_at) }}</dd>
          </div>
          <div class="flex gap-4">
            <dt class="w-24 shrink-0 text-rx-muted">你的角色</dt>
            <dd>{{ roleLabel }} · {{ canWrite ? "启用后可写" : "启用后只读" }}</dd>
          </div>
        </dl>

        <AppNotice v-if="error" class="mt-5" role="alert">{{ error }}</AppNotice>

        <div class="mt-6 flex flex-wrap gap-3">
          <AppButton variant="primary" :disabled="busy" @click="confirm">
            {{ busy ? "处理中…" : "确认启用" }}
          </AppButton>
          <AppButton variant="ghost" :disabled="busy" @click="later">稍后再说</AppButton>
        </div>
      </AppPanel>
    </div>
  </div>
</template>
