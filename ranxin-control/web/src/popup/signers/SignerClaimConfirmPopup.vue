<script setup lang="ts">
import { KeyRound, ShieldCheck, X } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import PopupFrame from "@/popup/base/PopupFrame.vue";
import type { SignerClaimDto } from "@/types/signers";

defineProps<{ claim: SignerClaimDto | null; busy?: boolean; error?: string }>();
const emit = defineEmits<{ close: []; confirm: [] }>();

function date(value: string | null) {
  return value ? new Date(value).toLocaleString("zh-CN") : "—";
}

function deviceText(value: Record<string, string> | null) {
  if (!value) return "未提供";
  return Object.entries(value)
    .map(([key, item]) => `${key}: ${item}`)
    .join(" · ");
}
</script>

<template>
  <PopupFrame
    :model-value="Boolean(claim)"
    title="确认启用签名者"
    :busy="busy"
    content-class="w-[calc(100vw-2rem)] max-w-lg rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && emit('close')"
  >
    <div v-if="claim" class="flex min-h-0 flex-col">
      <div
        class="flex shrink-0 items-start justify-between gap-4 border-b border-rx-border px-5 py-4"
      >
        <div class="flex items-start gap-3">
          <span
            class="grid size-9 shrink-0 place-items-center rounded-lg bg-rx-primary-muted text-rx-primary"
          >
            <KeyRound :size="18" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h3 class="text-base font-semibold text-rx-text">确认启用签名者</h3>
            <p class="mt-1 text-xs leading-relaxed text-rx-muted">
              公钥已经绑定到你的账号；启用后即可调用 Agent 接口。
            </p>
          </div>
        </div>
        <button
          type="button"
          class="rounded-md p-1 text-rx-text-tertiary hover:bg-rx-panel-elevated"
          aria-label="关闭"
          :disabled="busy"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </div>

      <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
        <div
          v-if="error"
          class="rounded-lg border border-rx-danger/20 bg-rx-danger/10 p-3 text-sm text-rx-danger"
          role="alert"
        >
          {{ error }}
        </div>

        <dl class="grid grid-cols-[80px_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[13px]">
          <dt class="text-rx-muted">设备</dt>
          <dd class="break-all">{{ deviceText(claim.device) }}</dd>
          <dt class="text-rx-muted">Principal</dt>
          <dd class="break-all font-mono text-xs">{{ claim.principal }}</dd>
          <dt class="text-rx-muted">公钥</dt>
          <dd class="break-all font-mono text-xs text-rx-muted">
            {{ claim.public_key ? `${claim.public_key.slice(0, 64)}…` : "已过期" }}
          </dd>
          <dt class="text-rx-muted">请求来源</dt>
          <dd class="break-all">{{ claim.ip_address || "未知" }}</dd>
          <dt class="text-rx-muted">登记时间</dt>
          <dd class="text-rx-text-secondary">{{ date(claim.created_at) }}</dd>
          <dt class="text-rx-muted">编号有效期</dt>
          <dd class="text-rx-text-secondary">{{ date(claim.expires_at) }}</dd>
        </dl>

        <p class="text-xs leading-relaxed text-rx-muted">
          启用后可在列表中随时停用或删除；停用后服务端最迟 60 秒拒绝该签名。
        </p>
      </div>

      <div class="flex shrink-0 justify-end gap-2 border-t border-rx-border px-5 py-4">
        <AppButton :disabled="busy" @click="emit('close')">稍后再说</AppButton>
        <AppButton variant="primary" :disabled="busy" @click="emit('confirm')">
          <ShieldCheck v-if="!busy" :size="15" aria-hidden="true" />
          {{ busy ? "启用中…" : "确认启用" }}
        </AppButton>
      </div>
    </div>
  </PopupFrame>
</template>
