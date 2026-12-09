<script setup lang="ts">
import { Check, Copy, KeyRound, Laptop, Pencil, RefreshCw, Trash2 } from "@lucide/vue";
import { useClipboard } from "@vueuse/core";
import { computed, onMounted, ref } from "vue";
import {
  activateSigner,
  claimSigner,
  deleteSigner,
  getSignerClaim,
  getSigners,
  getUsers,
  updateSigner,
} from "@/api";
import AppBadge from "@/components/base/AppBadge.vue";
import AppButton from "@/components/base/AppButton.vue";
import AppEmptyState from "@/components/base/AppEmptyState.vue";
import AppNotice from "@/components/base/AppNotice.vue";
import ConfirmDialog from "@/popup/base/ConfirmDialog.vue";
import SignerClaimConfirmPopup from "@/popup/signers/SignerClaimConfirmPopup.vue";
import type { UserDto } from "@/types/auth";
import type { SignerClaimDto, SignerDto } from "@/types/signers";

const REGISTER_COMMAND = "./scripts/agent-call.sh --register";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLE_LABEL: Record<string, string> = {
  super_admin: "超级管理员",
  admin: "管理员",
  viewer: "只读用户",
};

const signers = ref<SignerDto[]>([]);
const users = ref<UserDto[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const editingName = ref<number | null>(null);
const nameDraft = ref("");
const mutatingId = ref<number | null>(null);
const deleteTarget = ref<SignerDto | null>(null);
const deleting = ref(false);
const claimInput = ref("");
const claimBusy = ref(false);
const claimError = ref("");
const pendingClaim = ref<SignerClaimDto | null>(null);
const copiedPrincipal = ref<string | null>(null);
const { copy, isSupported } = useClipboard({ legacy: true });
const { copy: copyRegister, copied: registerCopied } = useClipboard({
  source: REGISTER_COMMAND,
  legacy: true,
});
let copyTimer: number | undefined;

const activeCount = computed(
  () => signers.value.filter((signer) => signer.enabled && !expired(signer.expires_at)).length,
);
const deleteMessage = computed(() => {
  const target = deleteTarget.value;
  if (!target) return "";
  return `删除后「${deviceName(target)}」将立即失去调用权限，相关审计记录会保留。`;
});

function message(cause: unknown) {
  return cause instanceof Error ? cause.message : "请求失败";
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const [signerResult, userResult] = await Promise.all([getSigners(), getUsers()]);
    signers.value = signerResult.data;
    users.value = userResult.data;
  } catch (cause) {
    error.value = message(cause);
  } finally {
    loading.value = false;
  }
}

function startName(signer: SignerDto) {
  editingName.value = signer.id;
  nameDraft.value = signer.display_name || "";
}

async function saveName(signer: SignerDto) {
  try {
    await updateSigner(signer.id, { display_name: nameDraft.value });
    editingName.value = null;
    await load();
  } catch (cause) {
    error.value = message(cause);
  }
}

async function toggle(signer: SignerDto) {
  if (mutatingId.value !== null) return;
  mutatingId.value = signer.id;
  error.value = "";
  try {
    await updateSigner(signer.id, { enabled: !signer.enabled });
    await load();
  } catch (cause) {
    error.value = message(cause);
  } finally {
    mutatingId.value = null;
  }
}

async function remove() {
  const target = deleteTarget.value;
  if (!target) return;
  deleting.value = true;
  error.value = "";
  try {
    await deleteSigner(target.id);
    deleteTarget.value = null;
    await load();
  } catch (cause) {
    error.value = message(cause);
  } finally {
    deleting.value = false;
  }
}

async function copyPrincipal(principal: string) {
  if (!isSupported.value) return;
  await copy(principal);
  copiedPrincipal.value = principal;
  window.clearTimeout(copyTimer);
  copyTimer = window.setTimeout(() => {
    copiedPrincipal.value = null;
  }, 1500);
}

function parseClaimCode(raw: string) {
  const value = raw.trim();
  if (!value) return null;
  let candidate = value;
  try {
    candidate = new URL(value, window.location.origin).searchParams.get("name") ?? value;
  } catch {
    candidate = value;
  }
  return UUID_PATTERN.test(candidate) ? candidate.toLowerCase() : null;
}

async function startClaim() {
  claimError.value = "";
  notice.value = "";
  const keyid = parseClaimCode(claimInput.value);
  if (!keyid) {
    claimError.value = "请粘贴认领编号，或注册命令输出的认领链接。";
    return;
  }
  claimBusy.value = true;
  try {
    let claim = (await getSignerClaim(keyid)).data;
    if (claim.status === "expired") {
      throw new Error("认领编号已失效，请在设备上重新运行注册命令。");
    }
    if (claim.status === "claimed" && !claim.claimed_by_me) {
      throw new Error("该密钥已被其他用户认领，无法绑定到当前账号。");
    }
    if (claim.status === "pending") {
      await claimSigner(keyid);
      claim = (await getSignerClaim(keyid)).data;
    }
    if (claim.signer_enabled) {
      notice.value = "该签名者已经启用，无需重复认领。";
      claimInput.value = "";
      await load();
      return;
    }
    if (!claim.signer_id) {
      throw new Error("认领记录关联的签名者已不存在，请重新登记。");
    }
    await load();
    pendingClaim.value = claim;
  } catch (cause) {
    claimError.value = message(cause);
  } finally {
    claimBusy.value = false;
  }
}

async function confirmClaim() {
  const claim = pendingClaim.value;
  if (!claim?.signer_id) return;
  claimBusy.value = true;
  claimError.value = "";
  try {
    await activateSigner(claim.signer_id);
    pendingClaim.value = null;
    claimInput.value = "";
    notice.value = "已认领并启用，列表已刷新。";
    await load();
  } catch (cause) {
    claimError.value = message(cause);
  } finally {
    claimBusy.value = false;
  }
}

function closeClaim() {
  pendingClaim.value = null;
  claimError.value = "";
}

function username(id: number) {
  return users.value.find((user) => user.id === id)?.username ?? `#${id}`;
}

function roleLabel(id: number) {
  const user = users.value.find(({ id: userId }) => userId === id);
  if (!user) return "账号缺失";
  if (!user.is_active) return "账号已禁用";
  return ROLE_LABEL[user.role] ?? user.role;
}

function accessLabel(signer: SignerDto) {
  const user = users.value.find(({ id }) => id === signer.user_id);
  if (!signer.enabled || expired(signer.expires_at) || user?.is_active === false)
    return "无访问权限";
  if (!user) return "账号状态未知";
  return user.role === "admin" || user.role === "super_admin" ? "读取与写入" : "仅读取";
}

function statusTone(signer: SignerDto): "success" | "warning" | "neutral" {
  if (!signer.enabled) return "neutral";
  return expired(signer.expires_at) ? "warning" : "success";
}

function statusLabel(signer: SignerDto) {
  if (!signer.enabled) return "已停用";
  return expired(signer.expires_at) ? "已到期" : "生效";
}

function deviceName(signer: SignerDto) {
  return signer.display_name || "未命名设备";
}

function shortPrincipal(principal: string) {
  const uuid = (principal.split("@")[0] ?? principal).replace(/^signer-/, "");
  const parts = uuid.split("-");
  if (parts.length === 5) return `signer-${parts[0]}…${parts[4]}`;
  return principal.split("@")[0] || principal;
}

function expired(value: string | null) {
  return value !== null && new Date(value).getTime() <= Date.now();
}

const absoluteTime = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const relativeTime = new Intl.RelativeTimeFormat("zh-CN", { numeric: "auto" });
const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

function date(value: string | null) {
  return value ? absoluteTime.format(new Date(value)) : "—";
}

function relative(value: string | null) {
  if (!value) return "从未使用";
  const diff = new Date(value).getTime() - Date.now();
  const abs = Math.abs(diff);
  if (abs < MINUTE) return "刚刚";
  if (abs < HOUR) return relativeTime.format(Math.round(diff / MINUTE), "minute");
  if (abs < DAY) return relativeTime.format(Math.round(diff / HOUR), "hour");
  if (abs < 30 * DAY) return relativeTime.format(Math.round(diff / DAY), "day");
  return date(value);
}

onMounted(load);
</script>

<template>
  <div class="space-y-4">
    <section class="rounded-xl border border-rx-border bg-rx-panel px-4 py-3.5">
      <div class="flex flex-col gap-3 xl:flex-row xl:items-center">
        <div class="flex min-w-0 items-center gap-3 xl:w-[260px] xl:shrink-0">
          <span
            class="grid size-9 shrink-0 place-items-center rounded-lg bg-rx-primary-muted text-rx-primary"
          >
            <KeyRound :size="16" aria-hidden="true" />
          </span>
          <div class="min-w-0">
            <h3 class="text-sm font-semibold">粘贴编号认领</h3>
            <p class="mt-0.5 text-[11px] leading-relaxed text-rx-muted">
              编号 5 分钟内有效，也可粘贴完整认领链接。
            </p>
          </div>
        </div>

        <form class="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row" @submit.prevent="startClaim">
          <label for="signer-claim-code" class="sr-only">认领编号</label>
          <input
            id="signer-claim-code"
            v-model="claimInput"
            class="min-w-0 flex-1 border border-rx-border bg-rx-bg px-3 text-xs"
            placeholder="粘贴认领编号或认领链接"
            autocomplete="off"
            spellcheck="false"
            :disabled="claimBusy"
          >
          <AppButton type="submit" variant="primary" :disabled="claimBusy || !claimInput.trim()">
            {{ claimBusy ? "正在认领…" : "认领并启用" }}
          </AppButton>
        </form>

        <div
          class="flex min-w-0 items-center gap-2 rounded-lg border border-dashed border-rx-border bg-rx-bg px-3 py-2 xl:w-[280px] xl:shrink-0"
        >
          <div class="min-w-0 flex-1">
            <p class="text-[10px] text-rx-muted">注册命令</p>
            <code class="block truncate text-[11px]">{{ REGISTER_COMMAND }}</code>
          </div>
          <button
            type="button"
            class="grid size-7 shrink-0 place-items-center rounded-md text-rx-muted hover:bg-rx-panel-elevated hover:text-rx-primary"
            :aria-label="registerCopied ? '已复制' : '复制注册命令'"
            :title="registerCopied ? '已复制' : '复制命令'"
            @click="copyRegister()"
          >
            <Check v-if="registerCopied" :size="13" />
            <Copy v-else :size="13" />
          </button>
        </div>
      </div>

      <p v-if="claimError" class="mt-2.5 text-xs leading-relaxed text-rx-danger" role="alert">
        {{ claimError }}
      </p>
      <p v-else-if="notice" class="mt-2.5 text-xs leading-relaxed text-rx-success" role="status">
        {{ notice }}
      </p>
    </section>

    <section class="min-w-0 overflow-hidden rounded-xl border border-rx-border bg-rx-panel">
      <header
        class="flex flex-wrap items-start justify-between gap-3 border-b border-rx-border px-5 py-4"
      >
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h3 class="text-[15px] font-semibold">设备签名者</h3>
            <AppBadge>{{ signers.length }} 台</AppBadge>
          </div>
          <p class="mt-1 text-xs leading-relaxed text-rx-muted">
            {{ activeCount }} 台生效 · 停用、到期或删除后，Agent 接口最迟 60 秒拒绝该签名。
          </p>
        </div>
        <AppButton size="sm" :disabled="loading" @click="load">
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': loading }" aria-hidden="true" />
          {{ loading ? "读取中" : "刷新" }}
        </AppButton>
      </header>

      <AppNotice v-if="error" class="mx-5" role="alert">{{ error }}</AppNotice>

      <div class="overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="border-b border-rx-border bg-rx-bg text-rx-muted">
            <tr>
              <th scope="col">设备 / Principal</th>
              <th scope="col">映射用户</th>
              <th scope="col">状态 / 权限</th>
              <th scope="col">到期</th>
              <th scope="col">最近使用</th>
              <th scope="col" class="text-right">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="signer in signers"
              :key="signer.id"
              class="border-b border-rx-border last:border-0"
            >
              <td>
                <div class="flex items-start gap-2.5">
                  <span
                    class="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-rx-border bg-rx-bg text-rx-primary"
                  >
                    <Laptop :size="15" aria-hidden="true" />
                  </span>
                  <div class="min-w-0">
                    <div v-if="editingName === signer.id" class="flex items-center gap-1.5">
                      <input
                        v-model="nameDraft"
                        class="w-36 rounded-md border border-rx-border bg-rx-bg px-2 text-xs"
                        maxlength="128"
                        aria-label="设备名称"
                        @keyup.enter="saveName(signer)"
                        @keyup.esc="editingName = null"
                      >
                      <button
                        type="button"
                        class="rounded bg-rx-primary px-2 py-1 text-[11px] text-rx-on-primary"
                        @click="saveName(signer)"
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        class="rounded border border-rx-border px-2 py-1 text-[11px]"
                        @click="editingName = null"
                      >
                        取消
                      </button>
                    </div>
                    <button
                      v-else
                      type="button"
                      class="flex max-w-[220px] items-center gap-1.5 text-left font-medium text-rx-text hover:text-rx-primary"
                      :title="`重命名「${deviceName(signer)}」`"
                      @click="startName(signer)"
                    >
                      <span class="truncate">{{ deviceName(signer) }}</span>
                      <Pencil :size="11" class="shrink-0 text-rx-muted" aria-hidden="true" />
                    </button>
                    <div class="mt-0.5 flex max-w-[220px] items-center gap-1">
                      <code class="truncate text-[11px] text-rx-muted" :title="signer.principal">{{
                        shortPrincipal(signer.principal)
                      }}</code>
                      <button
                        type="button"
                        class="shrink-0 rounded p-0.5 text-rx-muted hover:text-rx-primary"
                        :aria-label="`复制 ${signer.principal}`"
                        :title="copiedPrincipal === signer.principal ? '已复制' : '复制 Principal'"
                        @click="copyPrincipal(signer.principal)"
                      >
                        <Check v-if="copiedPrincipal === signer.principal" :size="12" />
                        <Copy v-else :size="12" />
                      </button>
                    </div>
                  </div>
                </div>
              </td>
              <td class="whitespace-nowrap">
                <p class="font-medium">{{ username(signer.user_id) }}</p>
                <p class="mt-0.5 text-[11px] text-rx-muted">{{ roleLabel(signer.user_id) }}</p>
              </td>
              <td class="whitespace-nowrap">
                <AppBadge :tone="statusTone(signer)">{{ statusLabel(signer) }}</AppBadge>
                <p class="mt-1 text-[11px] text-rx-muted">{{ accessLabel(signer) }}</p>
              </td>
              <td class="whitespace-nowrap text-xs">
                <span v-if="!signer.expires_at" class="text-rx-muted">永不过期</span>
                <span
                  v-else
                  :class="expired(signer.expires_at) ? 'text-rx-danger' : 'text-rx-text-secondary'"
                >
                  {{ date(signer.expires_at) }}
                </span>
              </td>
              <td class="whitespace-nowrap text-xs">
                <span
                  :class="signer.last_used_at ? 'text-rx-text-secondary' : 'text-rx-muted'"
                  :title="signer.last_used_at ? date(signer.last_used_at) : undefined"
                >
                  {{ relative(signer.last_used_at) }}
                </span>
              </td>
              <td class="text-right">
                <div class="flex items-center justify-end gap-1.5">
                  <AppButton size="sm" :disabled="mutatingId === signer.id" @click="toggle(signer)">
                    {{ signer.enabled ? "停用" : "启用" }}
                  </AppButton>
                  <button
                    type="button"
                    class="grid size-8 place-items-center rounded-lg text-rx-muted hover:bg-rx-danger-muted hover:text-rx-danger"
                    :aria-label="`删除 ${deviceName(signer)}`"
                    title="删除签名者"
                    @click="deleteTarget = signer"
                  >
                    <Trash2 :size="15" />
                  </button>
                </div>
              </td>
            </tr>
            <tr v-if="!signers.length">
              <AppEmptyState as="td" colspan="6">
                {{
                  loading
                    ? "正在读取签名者…"
                    : "还没有签名者。在上方粘贴编号认领，或在设备上运行注册命令。"
                }}
              </AppEmptyState>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <SignerClaimConfirmPopup
      :claim="pendingClaim"
      :busy="claimBusy"
      :error="claimError"
      @close="closeClaim"
      @confirm="confirmClaim"
    />

    <ConfirmDialog
      :model-value="Boolean(deleteTarget)"
      title="删除签名者"
      :message="deleteMessage"
      confirm-text="删除签名者"
      danger
      :loading="deleting"
      @update:model-value="!$event && (deleteTarget = null)"
      @confirm="remove"
    />
  </div>
</template>
