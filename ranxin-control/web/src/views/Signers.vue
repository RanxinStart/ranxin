<script setup lang="ts">
import { KeyRound, Plus, RefreshCw, Trash2 } from "@lucide/vue";
import { computed, onMounted, reactive, ref } from "vue";
import { createSigner, deleteSigner, getSigners, getUsers, updateSigner } from "@/api";
import PageHeading from "@/components/base/PageHeading.vue";
import type { UserDto } from "@/types/auth";
import type { SignerDto } from "@/types/signers";

defineProps<{ embedded?: boolean }>();

const signers = ref<SignerDto[]>([]);
const users = ref<UserDto[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const success = ref("");
const confirming = ref<number | null>(null);
const editingName = ref<number | null>(null);
const nameDraft = ref("");

const form = reactive({
  principal: "",
  public_key: "",
  user_id: 0,
  expires_at: "",
});

const canSubmit = computed(
  () => form.principal.trim() !== "" && form.public_key.trim() !== "" && form.user_id > 0,
);

const writableUsers = computed(() =>
  users.value.filter((user) => user.role === "admin" || user.role === "super_admin"),
);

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
    const first = writableUsers.value[0];
    if (!form.user_id && first) form.user_id = first.id;
  } catch (cause) {
    error.value = message(cause);
  } finally {
    loading.value = false;
  }
}

async function submit() {
  if (!canSubmit.value) return;
  saving.value = true;
  error.value = "";
  success.value = "";
  const principal = form.principal.trim();
  try {
    await createSigner({
      principal,
      public_key: form.public_key.trim(),
      user_id: form.user_id,
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
    });
    success.value = `已添加 ${principal}`;
    form.principal = "";
    form.public_key = "";
    form.expires_at = "";
    await load();
  } catch (cause) {
    error.value = message(cause);
  } finally {
    saving.value = false;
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
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : "保存失败";
  }
}

async function toggle(signer: SignerDto) {
  error.value = "";
  try {
    await updateSigner(signer.id, { enabled: !signer.enabled });
    await load();
  } catch (cause) {
    error.value = message(cause);
  }
}

async function remove(id: number) {
  error.value = "";
  try {
    await deleteSigner(id);
    confirming.value = null;
    await load();
  } catch (cause) {
    error.value = message(cause);
  }
}

function username(id: number) {
  return users.value.find((user) => user.id === id)?.username ?? `#${id}`;
}

function accessLabel(signer: SignerDto) {
  const user = users.value.find(({ id }) => id === signer.user_id);
  if (!signer.enabled || expired(signer.expires_at) || user?.is_active === false)
    return "无访问权限";
  if (!user) return "账号状态未知";
  return user.role === "admin" || user.role === "super_admin" ? "读取与写入" : "仅读取";
}

function expired(value: string | null) {
  return value !== null && new Date(value).getTime() <= Date.now();
}

function date(value: string | null) {
  return value ? new Date(value).toLocaleString() : "—";
}

onMounted(load);
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading v-if="!embedded" />
      <button
        type="button"
        class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
        @click="load"
      >
        <RefreshCw class="w-4 h-4" />
        刷新
      </button>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
      {{ error }}
    </div>
    <div
      v-if="success"
      class="mb-4 p-4 rounded-lg bg-rx-success/10 text-rx-success border border-rx-success/20"
    >
      {{ success }}
    </div>

    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
        <table class="w-full text-left text-sm">
          <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
            <tr>
              <th class="px-4 py-3 font-medium">Principal</th>
              <th class="px-4 py-3 font-medium">设备</th>
              <th class="px-4 py-3 font-medium">映射用户</th>
              <th class="px-4 py-3 font-medium">状态 / API 权限</th>
              <th class="px-4 py-3 font-medium">到期</th>
              <th class="px-4 py-3 font-medium">最近使用</th>
              <th class="px-4 py-3 font-medium">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="signer in signers"
              :key="signer.id"
              class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
            >
              <td class="px-4 py-3 font-mono text-rx-text break-all">{{ signer.principal }}</td>
              <td class="px-4 py-3">
                <div v-if="editingName === signer.id" class="flex items-center gap-1">
                  <input
                    v-model="nameDraft"
                    class="w-32 rounded border border-rx-border bg-rx-bg px-2 py-1 text-xs"
                    maxlength="128"
                    @keyup.enter="saveName(signer)"
                  >
                  <button
                    type="button"
                    class="rounded bg-rx-primary px-2 py-1 text-xs text-rx-on-primary"
                    @click="saveName(signer)"
                  >
                    保存
                  </button>
                  <button
                    type="button"
                    class="rounded border border-rx-border px-2 py-1 text-xs"
                    @click="editingName = null"
                  >
                    取消
                  </button>
                </div>
                <button
                  v-else
                  type="button"
                  class="text-left text-rx-muted hover:text-rx-primary"
                  @click="startName(signer)"
                >
                  {{ signer.display_name || "设置名称" }}
                </button>
              </td>
              <td class="px-4 py-3">{{ username(signer.user_id) }}</td>
              <td class="px-4 py-3">
                <span
                  v-if="signer.enabled && !expired(signer.expires_at)"
                  class="px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs"
                >
                  生效
                </span>
                <span v-else class="px-2 py-0.5 rounded bg-rx-danger/10 text-rx-danger text-xs">
                  {{ signer.enabled ? "已到期" : "已停用" }}
                </span>
                <span class="mt-1 block whitespace-nowrap text-xs text-rx-muted">{{
                  accessLabel(signer)
                }}</span>
              </td>
              <td class="px-4 py-3 text-rx-muted">{{ date(signer.expires_at) }}</td>
              <td class="px-4 py-3 text-rx-muted">{{ date(signer.last_used_at) }}</td>
              <td class="px-4 py-3">
                <div v-if="confirming === signer.id" class="flex items-center gap-2">
                  <button
                    type="button"
                    class="px-2 py-1 rounded bg-rx-danger text-rx-on-primary text-xs"
                    @click="remove(signer.id)"
                  >
                    确认删除
                  </button>
                  <button
                    type="button"
                    class="px-2 py-1 rounded border border-rx-border text-xs"
                    @click="confirming = null"
                  >
                    取消
                  </button>
                </div>
                <div v-else class="flex items-center gap-2">
                  <button
                    type="button"
                    class="px-2 py-1 rounded border border-rx-border text-xs hover:bg-rx-panel-elevated"
                    @click="toggle(signer)"
                  >
                    {{ signer.enabled ? "停用" : "启用" }}
                  </button>
                  <button
                    type="button"
                    class="p-1 rounded text-rx-muted hover:text-rx-danger"
                    title="删除"
                    @click="confirming = signer.id"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              </td>
            </tr>
            <tr v-if="signers.length === 0 && !loading">
              <td colspan="7" class="px-4 py-8 text-center text-rx-muted">
                尚未登记签名者，ranxin-skill 与 ranxin-view 的 Agent 接口会拒绝所有调用
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <form
        class="bg-rx-panel border border-rx-border rounded-xl p-5 space-y-4 self-start"
        @submit.prevent="submit"
      >
        <div class="flex items-center gap-2 text-rx-text">
          <KeyRound class="w-4 h-4" />
          <h2 class="text-sm font-medium">添加签名者</h2>
        </div>
        <label class="block text-sm">
          <span class="text-rx-muted">Principal</span>
          <input
            v-model="form.principal"
            type="text"
            placeholder="ranxin"
            class="mt-1 w-full px-3 py-2 rounded-lg bg-rx-bg border border-rx-border font-mono"
          >
        </label>
        <label class="block text-sm">
          <span class="text-rx-muted">公钥</span>
          <textarea
            v-model="form.public_key"
            rows="3"
            placeholder="ssh-ed25519 AAAA..."
            class="mt-1 w-full px-3 py-2 rounded-lg bg-rx-bg border border-rx-border font-mono text-xs"
          />
        </label>
        <label class="block text-sm">
          <span class="text-rx-muted">映射用户</span>
          <select
            v-model.number="form.user_id"
            class="mt-1 w-full px-3 py-2 rounded-lg bg-rx-bg border border-rx-border"
          >
            <option v-for="user in writableUsers" :key="user.id" :value="user.id">
              {{ user.username }}（{{ user.role }}）
            </option>
          </select>
        </label>
        <label class="block text-sm">
          <span class="text-rx-muted">到期时间（可选）</span>
          <input
            v-model="form.expires_at"
            type="datetime-local"
            class="mt-1 w-full px-3 py-2 rounded-lg bg-rx-bg border border-rx-border"
          >
        </label>
        <button
          type="submit"
          class="flex items-center justify-center gap-2 w-full px-3 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors disabled:opacity-50"
          :disabled="saving || !canSubmit"
        >
          <Plus class="w-4 h-4" />
          添加
        </button>
        <p class="text-xs text-rx-muted leading-relaxed">
          客户端自行生成密钥后在此登记公钥；私钥不会离开客户端。停用或删除后，
          ranxin-skill 最迟 60 秒内拒绝该 principal。公钥只接受单行
          <span class="font-mono">ssh-ed25519</span>
          内容。
        </p>
      </form>
    </div>
  </div>
</template>
