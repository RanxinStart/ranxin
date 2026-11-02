<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { KeyRound, Plus, RefreshCw, Ban, Copy, Check, X, Braces, Eye, Server } from 'lucide-vue-next'
import { getOAuthResources, rotateClientApiKey, getApiKeys, createApiKey, revokeApiKey, revealApiKey, getRootApiKey, rotateRootApiKey, getMcpConnectionTargets } from '../../api'
import ConfirmDialog from '../ConfirmDialog.vue'

/** API Key 列表项 */
interface ApiKeyItem {
  policy_mode?: string
  grants?: Array<{resource:string;target:string;scopes:string[]}>
  expires_at?: string | null
  id: number
  key_prefix: string
  client_name: string
  is_revoked: boolean
  created_at: string
  /** 最近一次 verify 成功时间（未使用过为 null） */
  last_used_at: string | null
  /** 最近一次 verify 的来源 IP（尽力透传，可能为内网容器 IP） */
  last_used_ip: string | null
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

// ── 内部 Root Key ─────────────────────────────────────────────

interface RootKeyInfo {
  id: number
  key_prefix: string
  client_name: string
  is_revoked: boolean
  created_at: string
  last_used_at: string | null
  last_used_ip: string | null
}

const rootKey = ref<RootKeyInfo | null>(null)
const rootLoading = ref(false)
const rootActionError = ref('')
const rotateDialogOpen = ref(false)
const rotating = ref(false)
const rotatedKey = ref<CreatedKey | null>(null)
const rotatedCopied = ref(false)

// 创建表单
const showCreate = ref(false)
const clientName = ref('')
const creating = ref(false)
const createdKey = ref<CreatedKey | null>(null)
const createError = ref('')

const grantResource=ref(''), grantTarget=ref(''), grantScopes=ref<string[]>([]), validDays=ref(30)
const resources=ref<Array<{name:string;resource:string;scopes:string[]}>>([])
const availableScopes=computed(()=>resources.value.find(r=>r.resource===grantResource.value)?.scopes??[])
async function loadResources(){try{resources.value=(await getOAuthResources()).data;grantResource.value=resources.value[0]?.resource??''}catch(e){error.value=String(e)}}
const rotateClientTarget=ref<ApiKeyItem|null>(null)
async function rotateClient(){if(!rotateClientTarget.value)return;creating.value=true;try{const r=await rotateClientApiKey(rotateClientTarget.value.id) as unknown as {data:CreatedKey};rotateClientTarget.value=null;showCreate.value=true;createdKey.value=r.data;await loadKeys()}catch(e){error.value=String(e)}finally{creating.value=false}}
loadResources()

// 吊销确认
const revokeTarget = ref<ApiKeyItem | null>(null)
const revoking = ref(false)

// 复制反馈
const copied = ref(false)

// ── MCP 接入示例弹框 ──────────────────────────────────────────

const props = withDefaults(defineProps<{ mode?: 'client' | 'service' }>(), { mode: 'client' })
const MCP_TARGETS = ref<Array<{ value: string; label: string; desc: string; resource:string; target:string; endpoint: string; serverName: string; headers: Record<string, string> }>>([])
const targetError = ref('')
async function loadTargets() {
  targetError.value = ''
  try {
    const response = await getMcpConnectionTargets()
    MCP_TARGETS.value = response.data.map(target => ({ value: target.value, label: target.label, desc: target.desc,
      endpoint: target.endpoint, resource:target.resource, target:target.target, serverName: target.server_name,
      headers: { 'X-API-Key': '', ...(target.target ? { target: target.target } : {}) } }))
    if (!MCP_TARGETS.value.some(target => target.value === selectedMcpTarget.value)) selectedMcpTarget.value = MCP_TARGETS.value[0]?.value ?? ''
  } catch (e: unknown) { targetError.value = e instanceof Error ? e.message : '读取 MCP 接入配置失败' }
}

/** 示例弹框状态：apiKey 为空串时使用占位符（列表入口拿不到明文） */
const mcpModal = reactive<{
  open: boolean
  apiKey: string
  clientName: string
  keyPrefix: string
  hasPlainKey: boolean
}>({
  open: false,
  apiKey: '',
  clientName: '',
  keyPrefix: '',
  hasPlainKey: false,
})
const selectedMcpTarget = ref('')
const configGrants=ref<Array<{resource:string;target:string;scopes:string[]}>|undefined>()
const availableTargets=computed(()=>configGrants.value?MCP_TARGETS.value.filter(t=>configGrants.value!.some(g=>g.resource===t.resource&&g.target===t.target)):MCP_TARGETS.value)

/** 当前选中的 MCP 目标元信息 */
const mcpTargetMeta = computed(
  () => availableTargets.value.find((t) => t.value === selectedMcpTarget.value) ?? availableTargets.value[0],
)

/** 生成 mcpServers JSON（明文可用时直接填入，否则保留占位符） */
const mcpJson = computed(() => {
  const meta = mcpTargetMeta.value
  if (!meta) return ''
  const apiKey = mcpModal.hasPlainKey && mcpModal.apiKey ? mcpModal.apiKey : '<你的 API Key>'
  const headers: Record<string, string> = { ...meta.headers, 'X-API-Key': apiKey }
  const config = {
    mcpServers: {
      [meta.serverName]: {
        type: 'http',
        transport: 'streamable',
        url: meta.endpoint,
        headers,
      },
    },
  }
  return JSON.stringify(config, null, 2)
})

/** 打开示例弹框：明文可用（创建成功流程）或仅前缀（列表入口） */
function openMcpModal(opts: { apiKey?: string; clientName: string; keyPrefix?: string; grants?:Array<{resource:string;target:string;scopes:string[]}> }) {
  configGrants.value=opts.grants
  mcpModal.open = true
  mcpModal.apiKey = opts.apiKey ?? ''
  mcpModal.clientName = opts.clientName
  mcpModal.keyPrefix = opts.keyPrefix ?? ''
  mcpModal.hasPlainKey = Boolean(opts.apiKey)
  selectedMcpTarget.value = availableTargets.value[0]?.value ?? ''
  mcpCopyState.value = 'idle'
}

function closeMcpModal() {
  mcpModal.open = false
  mcpModal.apiKey = ''
  mcpModal.hasPlainKey = false
}

// ── 查看 Key（回显）──────────────────────────────────────────

const revealModal = reactive<{
  open: boolean
  id: number
  clientName: string
  keyPrefix: string
  apiKey: string
  loading: boolean
  error: string
}>({
  open: false,
  id: 0,
  clientName: '',
  keyPrefix: '',
  apiKey: '',
  loading: false,
  error: '',
})

async function openReveal(k: ApiKeyItem) {
  revealModal.open = true
  revealModal.id = k.id
  revealModal.clientName = k.client_name
  revealModal.keyPrefix = k.key_prefix
  revealModal.apiKey = ''
  revealModal.error = ''
  revealModal.loading = true
  try {
    const data = await revealApiKey(k.id)
    if (revealModal.open && revealModal.id === k.id) revealModal.apiKey = data.api_key
  } catch (e: any) {
    revealModal.error = e.message
  } finally {
    revealModal.loading = false
  }
}

function closeReveal() {
  revealModal.open = false
  revealModal.apiKey = ''
}

const revealCopied = ref(false)

async function copyRevealKey() {
  if (!revealModal.apiKey) return
  try {
    await navigator.clipboard.writeText(revealModal.apiKey)
    revealCopied.value = true
    setTimeout(() => (revealCopied.value = false), 2000)
  } catch {
    /* 剪贴板不可用时静默忽略 */
  }
}

/** 复制配置反馈：idle | done | failed（失败可见，不静默吞掉剪贴板异常） */
const mcpCopyState = ref<'idle' | 'done' | 'failed'>('idle')

async function copyMcpJson() {
  try {
    await navigator.clipboard.writeText(mcpJson.value)
    mcpCopyState.value = 'done'
  } catch (e) {
    console.warn('复制 MCP 配置失败:', e)
    mcpCopyState.value = 'failed'
  }
  setTimeout(() => (mcpCopyState.value = 'idle'), 2000)
}

// ── 既有流程 ──────────────────────────────────────────────────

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
    if(!grantResource.value||!grantScopes.value.length) throw new Error("请选择资源和至少一项权限")
    const res = await createApiKey(name,[{resource:grantResource.value,target:grantTarget.value,scopes:grantScopes.value}],new Date(Date.now()+validDays.value*86400000).toISOString()) as { data: CreatedKey }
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

async function loadRoot() {
  rootLoading.value = true
  rootActionError.value = ''
  try {
    const res = await getRootApiKey() as { data: RootKeyInfo | null }
    rootKey.value = res.data
  } catch (e: any) {
    rootKey.value = null
    rootActionError.value = e.message
  } finally {
    rootLoading.value = false
  }
}

function refreshAll() {
  if (props.mode === 'service') loadRoot()
  else { loadKeys(); loadTargets() }
}

async function submitRotate() {
  if (rotating.value) return
  rotating.value = true
  rootActionError.value = ''
  try {
    const res = await rotateRootApiKey() as { data: CreatedKey }
    rotatedKey.value = res.data
    await loadRoot()
  } catch (e: any) {
    rootActionError.value = e.message
  } finally {
    rotating.value = false
    rotateDialogOpen.value = false
  }
}

async function copyRotatedKey() {
  if (!rotatedKey.value) return
  try {
    await navigator.clipboard.writeText(rotatedKey.value.api_key)
    rotatedCopied.value = true
    setTimeout(() => (rotatedCopied.value = false), 2000)
  } catch {
    /* 剪贴板不可用时静默忽略 */
  }
}

function closeRotated() {
  rotatedKey.value = null
  rotatedCopied.value = false
}

onMounted(refreshAll)
</script>

<template>
  <ConfirmDialog :model-value="!!rotateClientTarget" title="轮换客户端 Key" message="立即吊销旧 Key，保留授权和到期日。新明文只在成功后显示，请更新客户端配置。" confirm-text="轮换并吊销旧 Key" :loading="creating" @update:model-value="!$event && (rotateClientTarget=null)" @confirm="rotateClient" />
  <div>
    <div class="flex items-center justify-between mb-6">
      <div><h3 class="panel-title">{{ mode === 'service' ? '内部服务凭证' : '客户端 API Key' }}</h3><p class="page-description !mt-1">{{ mode === 'service' ? '高权限维护操作，轮换会影响服务间调用。' : '新 Key 限定资源、target、scope 与有效期；旧 Key 明确标记为兼容模式。' }}</p></div>
      <div class="flex items-center gap-2">
        <button
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="refreshAll"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          v-if="mode === 'client'"
          @click="openCreate"
        >
          <Plus class="w-4 h-4" />
          新建 API Key
        </button>
      </div>
    </div>

    <div v-if="mode === 'client'" class="panel flex flex-wrap items-center justify-between gap-4 p-5 mb-6">
      <div><h3 class="text-sm font-medium">连接 ChatGPT</h3><p class="page-description !mt-1">选择 OAuth 登录并授权，无需填写 API Key。支持自定义请求头的客户端仍可使用下方密钥。</p></div>
      <RouterLink to="/oauth" class="button">管理 MCP 授权</RouterLink>
    </div>
    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <!-- 内部 Root Key 独立卡片（不出现在下方客户端列表） -->
    <div v-if="mode === 'service'" class="mb-6 bg-rx-panel border border-rx-border rounded-xl p-4 sm:p-5">
      <div class="flex items-start justify-between gap-4 flex-wrap">
        <div class="flex items-center gap-3">
          <span class="p-2 rounded-lg bg-rx-primary/10 text-rx-primary">
            <Server class="w-4 h-4" />
          </span>
          <div>
            <h3 class="text-sm font-semibold text-rx-text">内部 Root Key</h3>
            <p class="text-xs text-rx-muted mt-0.5">
              容器 → 后端服务间调用专用，不发给任何客户端，不出现在下方列表
            </p>
          </div>
        </div>
        <button
          class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rx-warning/40 text-rx-warning hover:bg-rx-warning/10 text-sm transition-colors"
          @click="rotateDialogOpen = true"
        >
          <RefreshCw class="w-3.5 h-3.5" />
          轮换
        </button>
      </div>

      <div
        v-if="rootActionError"
        class="mt-3 p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
      >
        {{ rootActionError }}
      </div>

      <div v-if="rootLoading && !rootKey" class="mt-3 text-sm text-rx-muted">加载中...</div>

      <div v-else-if="rootKey" class="mt-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
        <div>
          <span class="block text-xs text-rx-muted mb-1">Key 前缀</span>
          <code class="font-mono text-rx-text">{{ rootKey.key_prefix }}...</code>
        </div>
        <div>
          <span class="block text-xs text-rx-muted mb-1">状态</span>
          <span
            v-if="!rootKey.is_revoked"
            class="px-2 py-0.5 rounded border text-xs text-rx-success bg-rx-success/10 border-rx-success/20"
          >启用</span>
          <span
            v-else
            class="px-2 py-0.5 rounded border text-xs text-rx-danger bg-rx-danger/10 border-rx-danger/20"
          >已吊销</span>
        </div>
        <div>
          <span class="block text-xs text-rx-muted mb-1">最后校验</span>
          <div v-if="rootKey.last_used_at" class="leading-tight">
            <div class="text-rx-text">{{ new Date(rootKey.last_used_at).toLocaleString() }}</div>
            <div v-if="rootKey.last_used_ip" class="text-xs text-rx-muted font-mono">
              {{ rootKey.last_used_ip }}
            </div>
          </div>
          <span v-else class="text-rx-muted">从未使用</span>
        </div>
        <div>
          <span class="block text-xs text-rx-muted mb-1">创建时间</span>
          <span class="text-rx-text">{{ new Date(rootKey.created_at).toLocaleString() }}</span>
        </div>
      </div>

      <div v-else class="mt-3 text-sm text-rx-muted">
        尚未创建内部 Root Key，点击右上角「轮换」生成。
      </div>
    </div>

    <template v-if="mode === 'client'">
    <div class="mb-2 text-sm text-rx-muted">客户端 Keys（发给外部客户端使用）</div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">ID</th>
            <th class="px-4 py-3 font-medium">客户端名称</th>
            <th class="px-4 py-3 font-medium">Key 前缀</th>
            <th class="px-4 py-3 font-medium">状态</th>
            <th class="px-4 py-3 font-medium">创建时间</th>
            <th class="px-4 py-3 font-medium" title="该 Key 最近一次被子系统向 control 发起校验的时间；读接口此前不校验会显示未使用">最后校验</th>
            <th class="px-4 py-3 font-medium text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="k in keys"
            :key="k.id"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3 font-mono text-rx-muted">{{ k.id }}</td>
            <td class="px-4 py-3 font-medium">{{ k.client_name }}<p class="text-xs text-rx-muted mt-1">{{ k.policy_mode === 'scoped' ? '限定资源 / scope' : '兼容旧 Key' }} · {{ k.expires_at ? new Date(k.expires_at).toLocaleDateString() : '无到期日' }}</p><p v-for="g in k.grants" :key="g.resource+g.target" class="text-xs text-rx-muted mt-1 break-all">{{ g.scopes.join(' · ') }}<br>{{ g.resource }}{{ g.target ? ' / target='+g.target : '' }}</p></td>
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
            <td class="px-4 py-3">
              <div v-if="k.last_used_at" class="leading-tight">
                <div class="text-rx-text">{{ new Date(k.last_used_at).toLocaleString() }}</div>
                <div v-if="k.last_used_ip" class="text-xs text-rx-muted font-mono">
                  {{ k.last_used_ip }}
                </div>
              </div>
              <span v-else class="text-rx-muted">从未使用</span>
            </td>
            <td class="px-4 py-3 text-right">
              <button class="button" :disabled="k.is_revoked" @click="rotateClientTarget=k">轮换</button>
              <button
                class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-text-secondary disabled:opacity-30 disabled:cursor-not-allowed"
                title="查看 Key"
                :disabled="k.is_revoked"
                @click="openReveal(k)"
              >
                <Eye class="w-4 h-4" />
              </button>
              <button
                class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-primary disabled:opacity-30 disabled:cursor-not-allowed"
                title="MCP 接入示例"
                :disabled="k.is_revoked"
                @click="openMcpModal({ clientName: k.client_name, keyPrefix: k.key_prefix, grants:k.policy_mode==='scoped'?k.grants:undefined })"
              >
                <Braces class="w-4 h-4" />
              </button>
              <button
                class="ml-1 p-1.5 rounded hover:bg-rx-panel-elevated text-rx-danger disabled:opacity-30 disabled:cursor-not-allowed"
                title="吊销"
                :disabled="k.is_revoked"
                @click="openRevoke(k)"
              >
                <Ban class="w-4 h-4" />
              </button>
            </td>
          </tr>
          <tr v-if="keys.length === 0 && !loading">
            <td colspan="7" class="px-4 py-8 text-center text-rx-muted">
              暂无 API Key，点击右上角新建
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    </template>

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
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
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

          <!-- 生成成功：展示明文 -->
          <div v-if="createdKey" class="space-y-3">
            <div class="p-3 rounded-lg bg-rx-success/10 border border-rx-success/20 text-sm text-rx-text">
              已创建 API Key，明文已加密存档——丢失时可随时在列表
              <span class="font-semibold">「查看 Key」</span>中回显，请先复制保存。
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
            <div class="flex justify-end gap-3">
              <button
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rx-primary/40 text-rx-primary hover:bg-rx-primary/10 transition-colors"
                @click="openMcpModal({ apiKey: createdKey.api_key, clientName: createdKey.client_name })"
              >
                <Braces class="w-4 h-4" />
                生成 MCP 配置
              </button>
              <button
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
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
                Key 绑定当前账号，审计保留用户与客户端身份。
              </p>
            </div>
            <div class="mcp-form-grid">
              <label class="mcp-full">授权资源<select v-model="grantResource" @change="grantScopes=[]"><option v-for="r in resources" :key="r.resource" :value="r.resource">{{ r.name }} · {{ r.resource }}</option></select></label>
              <label>target<input v-model="grantTarget" placeholder="缺省留空；照片填 photo"></label>
              <label>有效天数<input v-model.number="validDays" type="number" min="1" max="365"></label>
              <fieldset class="mcp-full flex flex-wrap gap-3"><legend class="text-xs text-rx-muted mb-2">最小权限</legend><label v-for="scope in availableScopes" :key="scope" class="!flex-row items-center"><input v-model="grantScopes" type="checkbox" :value="scope" class="!w-auto">{{ scope }}</label></fieldset>
            </div>
            <div class="flex justify-end gap-3">
              <button
                class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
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

    <!-- 查看 Key（回显）弹窗 -->
    <div
      v-if="revealModal.open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeReveal"
    >
      <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">查看 API Key</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeReveal"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="px-5 py-4 space-y-4">
          <div v-if="revealModal.error" class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm">
            {{ revealModal.error }}
          </div>

          <div class="text-sm text-rx-text-secondary">
            客户端：<span class="font-medium text-rx-text">{{ revealModal.clientName }}</span>
            <span class="mx-1 text-rx-muted">·</span>
            前缀：<code class="text-xs">{{ revealModal.keyPrefix }}...</code>
          </div>

          <div v-if="revealModal.loading" class="text-sm text-rx-muted">解密中...</div>

          <div v-else-if="revealModal.apiKey">
            <label class="block text-sm text-rx-muted mb-1">API Key（明文）</label>
            <div class="flex items-center gap-2">
              <code
                class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
              >{{ revealModal.apiKey }}</code>
              <button
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-sm transition-colors"
                @click="copyRevealKey"
              >
                <Copy v-if="!revealCopied" class="w-4 h-4" />
                <Check v-else class="w-4 h-4" />
                {{ revealCopied ? '已复制' : '复制' }}
              </button>
            </div>
            <div class="flex justify-end mt-4">
              <button
                class="flex items-center gap-1.5 px-4 py-2 rounded-lg border border-rx-primary/40 text-rx-primary hover:bg-rx-primary/10 transition-colors text-sm"
                @click="openMcpModal({ apiKey: revealModal.apiKey, clientName: revealModal.clientName, keyPrefix: revealModal.keyPrefix })"
              >
                <Braces class="w-4 h-4" />
                生成 MCP 配置
              </button>
            </div>
          </div>
        </div>

        <div class="flex justify-end px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeReveal"
          >
            关闭
          </button>
        </div>
      </div>
    </div>

    <!-- MCP 接入示例弹窗 -->
    <div
      v-if="mcpModal.open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeMcpModal"
    >
      <div class="w-full max-w-xl bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">MCP 接入示例</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeMcpModal"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="px-5 py-4 space-y-4">
          <div class="text-sm text-rx-text-secondary">
            客户端：<span class="font-medium text-rx-text">{{ mcpModal.clientName }}</span>
            <span class="mx-1 text-rx-muted">·</span>
            端点：<code class="text-xs">{{ mcpTargetMeta?.endpoint || '尚未配置' }}</code>
          </div>

          <!-- 无明文（列表入口）提示 -->
          <div
            v-if="!mcpModal.hasPlainKey"
            class="p-3 rounded-lg bg-rx-warning/10 border border-rx-warning/20 text-sm text-rx-text"
          >
            这里未自动带入 API Key 明文。下方配置中的
            <code class="text-xs">&lt;你的 API Key&gt;</code>
            请替换为你创建时保存的明文（前缀
            <code class="text-xs">{{ mcpModal.keyPrefix }}...</code> 可在列表中核对）。
          </div>

          <div v-if="targetError" role="alert" class="notice">{{ targetError }}</div>
          <p v-if="!MCP_TARGETS.length" class="text-sm text-rx-muted">暂无可用接入项，请先登记 MCP 服务或核对 OAuth 资源配置。</p>
          <!-- 选择 MCP 工具集 -->
          <div>
            <label class="block text-sm text-rx-muted mb-2">选择要使用的 MCP 服务</label>
            <div class="space-y-2">
              <label
                v-for="t in availableTargets"
                :key="t.value"
                class="flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors"
                :class="
                  selectedMcpTarget === t.value
                    ? 'border-rx-primary bg-rx-primary/10'
                    : 'border-rx-border hover:bg-rx-panel-elevated'
                "
              >
                <input
                  v-model="selectedMcpTarget"
                  type="radio"
                  :value="t.value"
                  class="mt-0.5 accent-rx-primary"
                />
                <span>
                  <span class="block text-sm font-medium text-rx-text">{{ t.label }}</span>
                  <span class="block text-xs text-rx-muted mt-0.5">{{ t.desc }}</span>
                </span>
              </label>
            </div>
          </div>

          <!-- JSON 配置 -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="block text-sm text-rx-muted">客户端配置（mcpServers JSON）</label>
              <button
                class="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-xs transition-colors"
                :disabled="!mcpJson"
                @click="copyMcpJson"
              >
                <Copy v-if="mcpCopyState !== 'done'" class="w-3.5 h-3.5" />
                <Check v-else class="w-3.5 h-3.5" />
                {{
                  mcpCopyState === 'done'
                    ? '已复制'
                    : mcpCopyState === 'failed'
                      ? '复制失败'
                      : '复制配置'
                }}
              </button>
            </div>
            <pre
              class="px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono overflow-x-auto max-h-64 overflow-y-auto text-rx-text"
            >{{ mcpJson }}</pre>
            <p class="mt-1.5 text-xs text-rx-muted">
              将配置粘贴到 MCP 客户端的 <code>mcpServers</code> 中即可使用；
              切换上方服务可实时更新配置。
            </p>
          </div>
        </div>

        <div class="flex justify-end px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeMcpModal"
          >
            关闭
          </button>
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
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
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
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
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

    <!-- 轮换 Root Key 确认 -->
    <ConfirmDialog
      v-model="rotateDialogOpen"
      title="轮换内部 Root Key"
      message="轮换后旧 key 立即失效。新明文需更新到 ranxin-view/.env 与 ranxin-agent-memory/.env 的 MCP_API_KEY，并重启两个 MCP 容器后服务间调用才能恢复。确定轮换？"
      confirm-text="轮换"
      danger
      :loading="rotating"
      @confirm="submitRotate"
    />

    <!-- 轮换成功：新明文一次性展示 -->
    <div
      v-if="rotatedKey"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeRotated"
    >
      <div class="w-full max-w-xl bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">Root Key 已轮换</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeRotated"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="px-5 py-4 space-y-4">
          <div class="p-3 rounded-lg bg-rx-warning/10 border border-rx-warning/20 text-sm text-rx-text">
            旧 key 已立即失效，请立即复制新明文并完成以下更新，否则容器出站校验将持续失败：
            <ol class="mt-2 list-decimal list-inside space-y-1 text-xs text-rx-muted">
              <li><code class="font-mono">ranxin-view/.env</code> 中的 <code class="font-mono">MCP_API_KEY=</code></li>
              <li><code class="font-mono">ranxin-agent-memory/.env</code> 中的 <code class="font-mono">MCP_API_KEY=</code></li>
              <li>重启 <code class="font-mono">ranxinview-mcp-doc</code> 与 <code class="font-mono">ranxin-agent-memory-mcp</code> 两个容器</li>
              <li>本地执行 <code class="font-mono">npm run env:lock -- &lt;密码&gt;</code> 同步加密入库</li>
            </ol>
          </div>

          <div>
            <label class="block text-sm text-rx-muted mb-1">新 API Key（明文，仅此一次）</label>
            <div class="flex items-center gap-2">
              <code
                class="flex-1 px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-xs font-mono break-all"
              >{{ rotatedKey.api_key }}</code>
              <button
                class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rx-primary hover:bg-rx-primary-hover text-sm transition-colors"
                @click="copyRotatedKey"
              >
                <Copy v-if="!rotatedCopied" class="w-4 h-4" />
                <Check v-else class="w-4 h-4" />
                {{ rotatedCopied ? '已复制' : '复制' }}
              </button>
            </div>
          </div>
        </div>

        <div class="flex justify-end px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeRotated"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
