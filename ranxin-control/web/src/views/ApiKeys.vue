<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { KeyRound, Plus, RefreshCw, Ban, Copy, Check, X } from 'lucide-vue-next'
import { getApiKeys, createApiKey, revokeApiKey } from '../api'

/** API Key 列表项 */
interface ApiKeyItem {
  id: number
  key_prefix: string
  client_name: string
  is_revoked: boolean
  created_at: string
}

/** 创建 API Key 返回的明文（仅展示一次） */
interface CreatedKey {
  id: number
  key_prefix: string
  client_name: string
  api_key: string
}

const keys = ref<ApiKeyItem[]>([])
const loading = ref(false)
const error = ref('')

// 创建表单
const showCreate = ref(false)
const clientName = ref('')
const creating = ref(false)
const createdKey = ref<CreatedKey | null>(null)
const createError = ref('')

// 吊销确认
const revokeTarget = ref<ApiKeyItem | null>(null)
const revoking = ref(false)

// 复制反馈
const copied = ref(false)

async function loadKeys() {
  loading.value = true
  error.value = ''
  try {
    const res = await getApiKeys() as { data: ApiKeyItem[] }
    keys.value = res.data
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function openCreate() {
  showCreate.value = true
  clientName.value = ''
  createdKey.value = null
  createError.value = ''
}

function closeCreate() {
  showCreate.value = false
  createdKey.value = null
}

async function submitCreate() {
  const name = clientName.value.trim()
  if (!name || creating.value) return
  creating.value = true
  createError.value = ''
  try {
    const res = await createApiKey(name) as { data: CreatedKey }
    createdKey.value = res.data
    clientName.value = ''
    await loadKeys()
  } catch (e: any) {
    createError.value = e.message
  } finally {
    creating.value = false
  }
}

async function copyKey() {
  if (!createdKey.value) return
  try {
    await navigator.clipboard.writeText(createdKey.value.api_key)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    /* 剪贴板不可用时静默忽略 */
  }
}

function openRevoke(k: ApiKeyItem) {
  revokeTarget.value = k
}

function closeRevoke() {
  revokeTarget.value = null
}

async function submitRevoke() {
  if (!revokeTarget.value || revoking.value) return
  revoking.value = true
  try {
    await revokeApiKey(revokeTarget.value.id)
    closeRevoke()
    await loadKeys()
  } catch (e: any) {
    error.value = e.message
  } finally {
    revoking.value = false
  }
}

onMounted(loadKeys)
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-2xl font-semibold">API Key 管理</h2>
      <div class="flex items-center gap-2">
        <button
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-white/5"
          @click="loadKeys"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          @click="openCreate"
        >
          <Plus class="w-4 h-4" />
          新建 API Key
        </button>
      </div>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-hidden">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">ID</th>
            <th class="px-4 py-3 font-medium">客户端名称</th>
            <th class="px-4 py-3 font-medium">Key 前缀</th>
            <th class="px-4 py-3 font-medium">状态</th>
            <th class="px-4 py-3 font-medium">创建时间</th>
            <th class="px-4 py-3 font-medium text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="k in keys"
            :key="k.id"
            class="border-b border-rx-border last:border-0 hover:bg-white/[0.02]"
          >
            <td class="px-4 py-3 font-mono text-rx-muted">{{ k.id }}</td>
            <td class="px-4 py-3 font-medium">{{ k.client_name }}</td>
            <td class="px-4 py-3 font-mono text-rx-muted">{{ k.key_prefix }}...</td>
            <td class="px-4 py-3">
              <span
                v-if="!k.is_revoked"
                class="px-2 py-0.5 rounded border text-xs text-rx-success bg-rx-success/10 border-rx-success/20"
              >
                启用
              </span>
              <span
                v-else
                class="px-2 py-0.5 rounded border text-xs text-rx-muted bg-rx-muted/10 border-rx-muted/20"
              >
                已吊销
              </span>
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ new Date(k.created_at).toLocaleString() }}
            </td>
            <td class="px-4 py-3 text-right">
              <button
                class="p-1.5 rounded hover:bg-white/5 text-rx-danger disabled:opacity-30 disabled:cursor-not-allowed"
                title="吊销"
                :disabled="k.is_revoked"
                @click="openRevoke(k)"
              >
                <Ban class="w-4 h-4" />
              </button>
            </td>
          </tr>
          <tr v-if="keys.length === 0 && !loading">
            <td colspan="6" class="px-4 py-8 text-center text-rx-muted">
              暂无 API Key，点击右上角新建
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 新建弹窗 -->
    <div
      v-if="showCreate"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeCreate"
    >
      <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">新建 API Key</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-white/5"
            aria-label="关闭"
            @click="closeCreate"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="px-5 py-4 space-y-4">
          <div v-if="createError" class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm">
            {{ createError }}
          </div>

          <!-- 生成成功：展示明文（仅一次） -->
          <div v-if="createdKey" class="space-y-3">
            <div class="p-3 rounded-lg bg-rx-success/10 border border-rx-success/20 text-sm text-rx-text">
              已创建 API Key，<span class="font-semibold text-rx-success">明文仅在本次显示</span>，请立即复制保存，关闭后将无法再次查看。
            </div>
            <div>
              <label class="block text-sm text-rx-muted mb-1">API Key（明文）</label>
              <div class="flex items-center gap-2">
                <code
                  class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
                >{{ createdKey.api_key }}</code>
                <button
                  class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-sm transition-colors"
                  @click="copyKey"
                >
                  <Copy v-if="!copied" class="w-4 h-4" />
                  <Check v-else class="w-4 h-4" />
                  {{ copied ? '已复制' : '复制' }}
                </button>
              </div>
            </div>
            <div class="text-sm text-rx-muted">
              客户端名称：<span class="text-rx-text">{{ createdKey.client_name }}</span>
            </div>
            <div class="flex justify-end">
              <button
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5"
                @click="closeCreate"
              >
                完成
              </button>
            </div>
          </div>

          <!-- 输入名称 -->
          <template v-else>
            <div>
              <label class="block text-sm text-rx-muted mb-1">客户端名称</label>
              <input
                v-model="clientName"
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="例如 claude-code / blog-mcp"
                @keyup.enter="submitCreate"
              />
              <p class="mt-1 text-xs text-rx-muted">
                该名称将作为操作留痕中的「操作者」标识。
              </p>
            </div>
            <div class="flex justify-end gap-3">
              <button
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5"
                @click="closeCreate"
              >
                取消
              </button>
              <button
                class="px-4 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover transition-colors disabled:opacity-50"
                :disabled="creating || !clientName.trim()"
                @click="submitCreate"
              >
                {{ creating ? '生成中...' : '生成' }}
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 吊销确认弹窗 -->
    <div
      v-if="revokeTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeRevoke"
    >
      <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">吊销 API Key</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-white/5"
            aria-label="关闭"
            @click="closeRevoke"
          >
            <X class="w-4 h-4" />
          </button>
        </div>
        <div class="px-5 py-4 text-sm text-rx-text-secondary">
          确定要吊销客户端
          <span class="font-semibold text-rx-text">{{ revokeTarget.client_name }}</span>
          的 API Key 吗？吊销后该 Key 将无法再访问 MCP 服务。
        </div>
        <div class="flex justify-end gap-3 px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5"
            @click="closeRevoke"
          >
            取消
          </button>
          <button
            class="px-4 py-2 rounded-lg bg-rx-danger hover:bg-rx-danger/90 text-white transition-colors disabled:opacity-50"
            :disabled="revoking"
            @click="submitRevoke"
          >
            {{ revoking ? '处理中...' : '确认吊销' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>