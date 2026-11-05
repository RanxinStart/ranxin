<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import CodeEditor from './CodeEditor.vue'
import StructureTree from './StructureTree.vue'
import {
  cfg,
  clearToken,
  errorMessage,
  getToken,
  isUnauthorized,
  login,
} from './api'
import type {
  ConfigDetail,
  ConfigSummary,
  Extension,
  Issue,
  OutputView,
  PreviewResult,
  RevisionDetail,
  RevisionSummary,
  TreeNode,
} from './types'

const authed = ref(Boolean(getToken()))
const loginForm = reactive({ username: '', password: '' })
const loginBusy = ref(false)

const configs = ref<ConfigSummary[]>([])
const selectedId = ref<number | null>(null)
const detail = ref<ConfigDetail | null>(null)
const content = ref('')
const tree = ref<TreeNode | null>(null)
const issues = ref<Issue[]>([])
const revisions = ref<RevisionSummary[]>([])
const dirty = ref(false)
const busy = ref(false)
const message = ref('')
const error = ref('')
const search = ref('')
const tab = ref<'tree' | 'outputs' | 'history'>('tree')
const tabs: Array<{ key: 'tree' | 'outputs' | 'history'; label: string }> = [
  { key: 'tree', label: '结构' },
  { key: 'outputs', label: 'Outputs' },
  { key: 'history', label: '历史' },
]
const selectedPointer = ref('')
const workspaceRef = ref<HTMLDivElement | null>(null)
const workspaceHeight = ref<number | null>(null)

let workspaceObserver: ResizeObserver | undefined

function updateWorkspaceHeight() {
  if (window.innerWidth < 1280 || !workspaceRef.value) {
    workspaceHeight.value = null
    return
  }
  const top = workspaceRef.value.getBoundingClientRect().top + window.scrollY
  workspaceHeight.value = Math.max(480, Math.round(window.innerHeight - top - 24))
}

const showCreate = ref(false)
const createForm = reactive({
  name: '',
  extension: 'yaml' as Extension,
  content: '',
})

const outputForm = reactive({
  id: null as number | null,
  name: '',
  pointer: '',
  include_key: false,
  enabled: true,
})

const preview = ref<{ output: OutputView; data: PreviewResult } | null>(null)
const viewingRevision = ref<RevisionDetail | null>(null)
const diffText = ref('')
const diffFrom = ref<number | null>(null)
const diffTo = ref<number | null>(null)
const revealed = ref<Set<number>>(new Set())

type PendingKind =
  | 'delete-config'
  | 'delete-output'
  | 'revoke-token'
  | 'rotate-token'
  | 'restore'
const pendingAction = ref<{ kind: PendingKind; id: number } | null>(null)

let applyingContent = false
let validateTimer: number | undefined
let messageTimer: number | undefined

const filteredConfigs = computed(() => {
  const keyword = search.value.trim().toLowerCase()
  if (!keyword) return configs.value
  return configs.value.filter((item) =>
    `${item.name} ${item.extension}`.toLowerCase().includes(keyword)
  )
})

const statusLabel = computed(() => {
  if (!detail.value) return ''
  if (detail.value.status === 'synced') return '已同步'
  if (detail.value.status === 'draft') return '草稿未生效'
  return '尚未生效'
})

const statusClass = computed(() => {
  if (!detail.value) return ''
  if (detail.value.status === 'synced') return 'bg-emerald-100 text-emerald-700'
  if (detail.value.status === 'draft') return 'bg-amber-100 text-amber-700'
  return 'bg-slate-100 text-slate-500'
})

const hasErrors = computed(() => issues.value.some((item) => item.severity === 'error'))

const pendingLabel = computed(() => {
  const pending = pendingAction.value
  if (!pending) return ''
  if (pending.kind === 'delete-config') return '删除该配置及全部版本、Output 与 Token？'
  if (pending.kind === 'delete-output') return '删除该 Output 及其全部 Token？'
  if (pending.kind === 'revoke-token') return '吊销该 Token？之后使用该地址将立即返回 404。'
  if (pending.kind === 'rotate-token') return '轮换 Token？旧 Token 将立即失效。'
  return '用该版本内容创建新 Revision 并重新校验？'
})

function notify(text: string) {
  message.value = text
  window.clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => {
    message.value = ''
  }, 5000)
}

function fail(err: any) {
  if (isUnauthorized(err)) {
    authed.value = false
    clearToken()
    error.value = '登录已失效，请重新登录'
    return
  }
  error.value = errorMessage(err)
  window.setTimeout(() => {
    if (error.value === errorMessage(err)) error.value = ''
  }, 8000)
}

function defaultContent(extension: Extension) {
  if (extension === 'json') return '{\n  \n}\n'
  return '# 在这里写入完整配置\n'
}

function formatTime(value: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('zh-CN')
}

function applyDetail(data: ConfigDetail) {
  applyingContent = true
  detail.value = data
  content.value = data.head?.content ?? defaultContent(data.extension as Extension)
  issues.value = data.head?.issues ?? []
  tree.value = data.tree
  selectedPointer.value = ''
  dirty.value = false
  preview.value = null
  viewingRevision.value = null
  window.setTimeout(() => {
    applyingContent = false
  }, 0)
  void nextTick(updateWorkspaceHeight)
}

async function refreshList() {
  try {
    configs.value = await cfg.listConfigs()
    if (!selectedId.value && configs.value.length > 0) {
      await selectConfig(configs.value[0].id)
    }
  } catch (err) {
    fail(err)
  }
}

async function selectConfig(id: number) {
  selectedId.value = id
  busy.value = true
  error.value = ''
  try {
    const data = await cfg.getConfig(id)
    applyDetail(data)
    revisions.value = await cfg.listRevisions(id)
    diffFrom.value = revisions.value[1]?.id ?? null
    diffTo.value = revisions.value[0]?.id ?? null
    diffText.value = ''
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

async function reloadDetail() {
  if (!selectedId.value) return
  const data = await cfg.getConfig(selectedId.value)
  applyDetail(data)
  revisions.value = await cfg.listRevisions(selectedId.value)
}

function scheduleValidate() {
  window.clearTimeout(validateTimer)
  validateTimer = window.setTimeout(() => {
    void validateContent(true)
  }, 900)
}

async function validateContent(silent = false) {
  if (!selectedId.value || busy.value) return
  try {
    const result = await cfg.validateContent(selectedId.value, content.value)
    issues.value = result.issues
    tree.value = result.tree
  } catch (err) {
    if (!silent) fail(err)
  }
}

watch(content, () => {
  if (applyingContent) return
  dirty.value = true
  scheduleValidate()
})

async function submitLogin() {
  if (!loginForm.username.trim() || !loginForm.password) {
    error.value = '请输入用户名与密码'
    return
  }
  loginBusy.value = true
  error.value = ''
  try {
    await login(loginForm.username.trim(), loginForm.password)
    authed.value = true
    await refreshList()
  } catch (err) {
    fail(err)
  } finally {
    loginBusy.value = false
  }
}

function logout() {
  clearToken()
  authed.value = false
  detail.value = null
  configs.value = []
  selectedId.value = null
}

function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const reader = new FileReader()
  reader.onload = () => {
    createForm.content = String(reader.result ?? '')
    const ext = file.name.split('.').pop()?.toLowerCase()
    if (ext === 'yaml' || ext === 'yml' || ext === 'json') {
      createForm.extension = ext
    }
    if (!createForm.name) {
      createForm.name = file.name.replace(/\.(yaml|yml|json)$/i, '')
    }
  }
  reader.readAsText(file)
  input.value = ''
}

async function createConfig() {
  if (!createForm.name.trim()) {
    error.value = '请填写配置名称'
    return
  }
  busy.value = true
  error.value = ''
  try {
    const payload: {
      name: string
      extension: Extension
      content?: string
    } = {
      name: createForm.name.trim(),
      extension: createForm.extension,
    }
    if (createForm.content.trim()) payload.content = createForm.content
    const created = await cfg.createConfig(payload)
    createForm.name = ''
    createForm.content = ''
    showCreate.value = false
    await refreshList()
    await selectConfig(created.id)
    notify('配置已创建')
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

async function saveContent() {
  if (!selectedId.value || !detail.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await cfg.saveContent(selectedId.value, {
      content: content.value,
      expected_head_revision_id: detail.value.head_revision_id,
      note: '',
    })
    await refreshList()
    await selectConfig(selectedId.value)
    if (result.activated) {
      notify(`版本 #${result.revision_no} 已保存并生效`)
    } else {
      notify(`版本 #${result.revision_no} 已保存为草稿，公开地址仍输出旧生效版本`)
    }
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

function selectTreePointer(pointer: string) {
  selectedPointer.value = pointer
}

function openOutputForm(pointer = selectedPointer.value) {
  outputForm.id = null
  outputForm.pointer = pointer
  outputForm.include_key = Boolean(pointer)
  outputForm.enabled = true
  outputForm.name = pointer ? `字段 ${pointer}` : '完整文件'
}

function editOutput(output: OutputView) {
  outputForm.id = output.id
  outputForm.name = output.name
  outputForm.pointer = output.pointer ?? ''
  outputForm.include_key = output.include_key
  outputForm.enabled = output.enabled
}

async function saveOutput() {
  if (!selectedId.value) return
  if (outputForm.id === null && !outputForm.name.trim()) {
    error.value = '请填写 Output 名称'
    return
  }
  busy.value = true
  error.value = ''
  const pointer = outputForm.pointer.trim() || null
  const includeKey = pointer ? outputForm.include_key : false
  try {
    if (outputForm.id === null) {
      await cfg.createOutput(selectedId.value, {
        name: outputForm.name.trim(),
        pointer,
        include_key: includeKey,
        enabled: outputForm.enabled,
      })
      notify('Output 已创建，并已签发默认 Token')
    } else {
      await cfg.updateOutput(outputForm.id, {
        name: outputForm.name.trim(),
        pointer,
        include_key: includeKey,
        enabled: outputForm.enabled,
      })
      notify('Output 已更新')
    }
    outputForm.id = null
    outputForm.name = ''
    outputForm.pointer = ''
    await reloadDetail()
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

async function toggleOutput(output: OutputView) {
  busy.value = true
  try {
    await cfg.updateOutput(output.id, { enabled: !output.enabled })
    await reloadDetail()
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

async function previewOutput(output: OutputView) {
  try {
    const data = await cfg.previewOutput(output.id)
    preview.value = { output, data }
  } catch (err) {
    fail(err)
  }
}

async function addToken(output: OutputView) {
  busy.value = true
  try {
    await cfg.createToken(output.id)
    await reloadDetail()
    notify('已签发新 Token')
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

function tokenDisplay(token: string | null, id: number) {
  if (!token) return '无法解密（密钥可能已变更）'
  if (revealed.value.has(id)) return token
  return `${token.slice(0, 6)}••••••${token.slice(-4)}`
}

function toggleReveal(id: number) {
  const next = new Set(revealed.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  revealed.value = next
}

async function copyText(value: string | null) {
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    notify('已复制到剪贴板')
  } catch {
    error.value = '浏览器拒绝写入剪贴板'
  }
}

async function showRevision(revision: RevisionSummary) {
  if (!selectedId.value) return
  try {
    viewingRevision.value = await cfg.getRevision(selectedId.value, revision.id)
  } catch (err) {
    fail(err)
  }
}

async function runDiff() {
  if (!selectedId.value || diffFrom.value === null || diffTo.value === null) {
    error.value = '请选择要对比的两个版本'
    return
  }
  try {
    const result = await cfg.diffRevisions(
      selectedId.value,
      diffFrom.value,
      diffTo.value
    )
    diffText.value = result.diff
  } catch (err) {
    fail(err)
  }
}

function requestAction(kind: PendingKind, id: number) {
  pendingAction.value = { kind, id }
}

async function confirmAction() {
  const pending = pendingAction.value
  if (!pending) return
  pendingAction.value = null
  busy.value = true
  error.value = ''
  try {
    if (pending.kind === 'delete-config') {
      await cfg.deleteConfig(pending.id)
      selectedId.value = null
      detail.value = null
      await refreshList()
      notify('配置已删除')
    } else if (pending.kind === 'delete-output') {
      await cfg.deleteOutput(pending.id)
      await reloadDetail()
      notify('Output 已删除')
    } else if (pending.kind === 'revoke-token') {
      await cfg.revokeToken(pending.id)
      await reloadDetail()
      notify('Token 已吊销')
    } else if (pending.kind === 'rotate-token') {
      await cfg.rotateToken(pending.id)
      await reloadDetail()
      notify('Token 已轮换')
    } else {
      if (!selectedId.value || !detail.value) return
      const result = await cfg.restoreRevision(selectedId.value, {
        revision_id: pending.id,
        expected_head_revision_id: detail.value.head_revision_id,
      })
      await refreshList()
      await selectConfig(selectedId.value)
      notify(
        result.activated
          ? '版本已恢复并生效'
          : '版本内容已保存，但校验未通过，仍保持旧生效版本'
      )
    }
  } catch (err) {
    fail(err)
  } finally {
    busy.value = false
  }
}

watch([error, message, pendingAction], () => {
  void nextTick(updateWorkspaceHeight)
})

onMounted(() => {
  window.addEventListener('resize', updateWorkspaceHeight)
  workspaceObserver = new ResizeObserver(updateWorkspaceHeight)
  workspaceObserver.observe(document.documentElement)
  if (authed.value) void refreshList()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', updateWorkspaceHeight)
  workspaceObserver?.disconnect()
  window.clearTimeout(validateTimer)
  window.clearTimeout(messageTimer)
})
</script>

<template>
  <div
    class="bg-gradient-to-br from-slate-100 via-sky-50 to-indigo-50 px-4 py-6 text-slate-800"
    :class="authed ? '' : 'min-h-screen'"
  >
    <div v-if="!authed" class="mx-auto mt-24 w-full max-w-md rounded-3xl border border-white/70 bg-white/70 p-8 shadow-xl backdrop-blur-lg">
      <h1 class="text-xl font-semibold text-slate-800">ConfigHub</h1>
      <p class="mt-2 text-sm text-slate-500">使用 ranxin-control 账号登录以管理配置与 Token。</p>
      <div class="mt-6 space-y-3">
        <input
          v-model="loginForm.username"
          class="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm outline-none focus:border-sky-400"
          placeholder="用户名"
          autocomplete="username"
          @keyup.enter="submitLogin"
        />
        <input
          v-model="loginForm.password"
          type="password"
          class="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm outline-none focus:border-sky-400"
          placeholder="密码"
          autocomplete="current-password"
          @keyup.enter="submitLogin"
        />
        <button
          class="w-full rounded-xl bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-700 disabled:opacity-50"
          :disabled="loginBusy"
          @click="submitLogin"
        >
          {{ loginBusy ? '登录中…' : '登录' }}
        </button>
        <p v-if="error" class="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-600">{{ error }}</p>
      </div>
    </div>

    <div v-else class="mx-auto flex max-w-[1480px] flex-col gap-4">
      <header class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/70 px-5 py-3 shadow-sm backdrop-blur-md">
        <div>
          <h1 class="text-lg font-semibold">ConfigHub</h1>
          <p class="text-xs text-slate-500">完整配置文件 · 版本校验 · 字段级输出 · 可吊销 Token</p>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300"
            @click="logout"
          >
            退出登录
          </button>
        </div>
      </header>

      <div
        v-if="pendingAction"
        class="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800"
      >
        <span>{{ pendingLabel }}</span>
        <div class="flex gap-2">
          <button class="rounded-lg bg-amber-600 px-3 py-1 text-xs font-medium text-white" @click="confirmAction">
            确认
          </button>
          <button class="rounded-lg border border-amber-300 px-3 py-1 text-xs" @click="pendingAction = null">
            取消
          </button>
        </div>
      </div>

      <div v-if="error" class="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm text-rose-700">
        {{ error }}
      </div>
      <div v-if="message" class="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">
        {{ message }}
      </div>

      <div
        ref="workspaceRef"
        class="flex flex-col gap-4 lg:flex-row"
        :style="workspaceHeight ? { height: `${workspaceHeight}px` } : undefined"
      >
        <aside
          class="w-full shrink-0 rounded-2xl border border-white/70 bg-white/70 p-3 shadow-sm backdrop-blur-md lg:w-72 xl:flex xl:h-full xl:min-h-0 xl:flex-col"
        >
          <div class="flex items-center gap-2">
            <input
              v-model="search"
              class="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs outline-none focus:border-sky-400"
              placeholder="搜索配置"
            />
            <button
              class="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
              @click="showCreate = !showCreate"
            >
              {{ showCreate ? '收起' : '新建' }}
            </button>
          </div>

          <div v-if="showCreate" class="mt-3 space-y-2 rounded-xl border border-slate-200 bg-white/80 p-3">
            <input
              v-model="createForm.name"
              class="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-sky-400"
              placeholder="配置名称"
            />
            <select
              v-model="createForm.extension"
              class="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-sky-400"
            >
              <option value="yaml">YAML (.yaml)</option>
              <option value="yml">YAML (.yml)</option>
              <option value="json">JSON (.json)</option>
            </select>
            <label class="block cursor-pointer rounded-lg border border-dashed border-slate-300 px-2 py-2 text-center text-[11px] text-slate-500 hover:border-sky-400">
              导入文件
              <input class="hidden" type="file" accept=".yaml,.yml,.json" @change="onImportFile" />
            </label>
            <textarea
              v-model="createForm.content"
              class="h-24 w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
              placeholder="可留空，创建后在编辑器中写入"
            />
            <button
              class="w-full rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              :disabled="busy"
              @click="createConfig"
            >
              创建配置
            </button>
          </div>

          <div class="mt-3 max-h-[60vh] space-y-1 overflow-y-auto pr-1 xl:max-h-none xl:min-h-0 xl:flex-1">
            <button
              v-for="item in filteredConfigs"
              :key="item.id"
              class="w-full rounded-xl px-3 py-2 text-left transition"
              :class="item.id === selectedId ? 'bg-sky-50 ring-1 ring-sky-200' : 'hover:bg-slate-50'"
              @click="selectConfig(item.id)"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="truncate text-sm font-medium">{{ item.name }}</span>
                <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                  {{ item.extension }}
                </span>
              </div>
              <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>{{ item.output_count }} 个 Output</span>
                <span v-if="item.status === 'synced'" class="text-emerald-600">已同步</span>
                <span v-else-if="item.status === 'draft'" class="text-amber-600">草稿</span>
                <span v-else>未生效</span>
              </div>
            </button>
            <p v-if="filteredConfigs.length === 0" class="px-2 py-6 text-center text-xs text-slate-400">
              还没有配置
            </p>
          </div>
        </aside>

        <main class="min-w-0 flex-1 xl:flex xl:h-full xl:min-h-0 xl:flex-col">
          <div v-if="!detail" class="rounded-2xl border border-white/70 bg-white/70 p-12 text-center text-sm text-slate-400">
            选择或创建一个配置开始编辑
          </div>

          <div v-else class="space-y-4 xl:flex xl:h-full xl:min-h-0 xl:flex-col">
            <div class="rounded-2xl border border-white/70 bg-white/70 px-5 py-4 shadow-sm backdrop-blur-md xl:shrink-0">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="truncate text-base font-semibold">{{ detail.name }}</h2>
                    <span class="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-500">
                      {{ detail.extension }}
                    </span>
                    <span class="rounded-full px-2 py-0.5 text-[11px] font-medium" :class="statusClass">
                      {{ statusLabel }}
                    </span>
                    <span v-if="dirty" class="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] text-sky-700">
                      编辑中
                    </span>
                  </div>
                  <p class="mt-1 text-[11px] text-slate-400">
                    head #{{ detail.head?.revision_no ?? '—' }} · active
                    #{{ detail.active?.revision_no ?? '—' }}
                  </p>
                </div>
                <div class="flex flex-wrap items-center gap-2">
                  <button
                    class="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300"
                    :disabled="busy"
                    @click="validateContent(false)"
                  >
                    仅校验
                  </button>
                  <button
                    class="rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:opacity-50"
                    :disabled="busy || !dirty"
                    @click="saveContent"
                  >
                    {{ busy ? '处理中…' : '保存并校验' }}
                  </button>
                  <button
                    class="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50"
                    @click="requestAction('delete-config', detail.id)"
                  >
                    删除
                  </button>
                </div>
              </div>

              <p
                v-if="detail.status === 'draft'"
                class="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700"
              >
                当前 head 未通过校验，公开地址继续输出 active 版本。修复问题后保存即可自动生效。
              </p>
              <p
                v-else-if="detail.status === 'inactive'"
                class="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500"
              >
                尚无生效版本。已启用的 Output 需等待下一次通过校验的保存。
              </p>
            </div>

            <div
              class="grid grid-cols-1 gap-4 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]"
            >
              <section class="space-y-3 xl:flex xl:min-h-0 xl:flex-col">
                <CodeEditor
                  v-model="content"
                  :key="detail.id + '-' + detail.extension"
                  :language="detail.extension === 'json' ? 'json' : 'yaml'"
                  height="auto"
                  class="h-[420px] xl:h-auto xl:min-h-0 xl:flex-1"
                />
                <div class="rounded-2xl border border-white/70 bg-white/70 p-4 shadow-sm backdrop-blur-md xl:shrink-0">
                  <div class="flex items-center justify-between">
                    <h3 class="text-sm font-semibold">诊断</h3>
                    <span
                      class="rounded-full px-2 py-0.5 text-[11px]"
                      :class="hasErrors ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'"
                    >
                      {{ hasErrors ? '存在错误' : issues.length ? '通过（含提示）' : '通过' }}
                    </span>
                  </div>
                  <ul v-if="issues.length" class="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
                    <li
                      v-for="(issue, index) in issues"
                      :key="index"
                      class="rounded-xl px-3 py-2 text-xs"
                      :class="
                        issue.severity === 'error'
                          ? 'bg-rose-50 text-rose-700'
                          : issue.severity === 'warning'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-sky-50 text-sky-700'
                      "
                    >
                      <div class="flex flex-wrap items-center gap-2">
                        <span class="font-mono text-[10px] font-semibold">{{ issue.code }}</span>
                        <span v-if="issue.line" class="text-[10px] opacity-70">
                          第 {{ issue.line }} 行{{ issue.column ? `，第 ${issue.column} 列` : '' }}
                        </span>
                        <span v-if="issue.output_name" class="text-[10px] opacity-70">
                          Output: {{ issue.output_name }}
                        </span>
                      </div>
                      <p class="mt-0.5">{{ issue.message }}</p>
                    </li>
                  </ul>
                  <p v-else class="mt-2 text-xs text-slate-400">没有发现问题</p>
                </div>
              </section>

              <section
                class="min-w-0 rounded-2xl border border-white/70 bg-white/70 shadow-sm backdrop-blur-md xl:flex xl:min-h-0 xl:flex-col"
              >
                <div class="flex gap-1 border-b border-slate-100 p-2">
                  <button
                    v-for="item in tabs"
                    :key="item.key"
                    class="rounded-lg px-3 py-1.5 text-xs font-medium transition"
                    :class="tab === item.key ? 'bg-slate-900 text-white' : 'text-slate-500 hover:bg-slate-100'"
                    @click="tab = item.key"
                  >
                    {{ item.label }}
                  </button>
                </div>

                <div v-if="tab === 'tree'" class="max-h-[62vh] overflow-y-auto p-3 xl:max-h-none xl:min-h-0 xl:flex-1">
                  <div class="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span class="truncate font-mono">已选: {{ selectedPointer || '—' }}</span>
                    <button
                      class="ml-auto rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500"
                      @click="openOutputForm()"
                    >
                      基于此字段创建 Output
                    </button>
                  </div>
                  <StructureTree
                    v-if="tree"
                    :node="tree"
                    :selected-pointer="selectedPointer"
                    @select="selectTreePointer"
                  />
                  <p v-else class="py-6 text-center text-xs text-slate-400">
                    当前内容无法解析结构；完整文件输出仍可使用
                  </p>
                </div>

                <div v-else-if="tab === 'outputs'" class="max-h-[62vh] space-y-3 overflow-y-auto p-3 xl:max-h-none xl:min-h-0 xl:flex-1">
                  <div class="space-y-2 rounded-xl border border-slate-200 bg-white/80 p-3">
                    <div class="flex items-center justify-between">
                      <h3 class="text-xs font-semibold">
                        {{ outputForm.id === null ? '新建 Output' : '编辑 Output' }}
                      </h3>
                      <button class="text-[11px] text-slate-400 hover:text-slate-600" @click="openOutputForm()">
                        新建
                      </button>
                    </div>
                    <input
                      v-model="outputForm.name"
                      class="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:border-sky-400"
                      placeholder="Output 名称"
                    />
                    <input
                      v-model="outputForm.pointer"
                      class="w-full rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-xs outline-none focus:border-sky-400"
                      placeholder="JSON Pointer，留空表示完整文件"
                    />
                    <div class="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                      <label class="flex items-center gap-1">
                        <input v-model="outputForm.include_key" type="checkbox" />
                        包含字段名
                      </label>
                      <label class="flex items-center gap-1">
                        <input v-model="outputForm.enabled" type="checkbox" />
                        启用
                      </label>
                      <button
                        class="ml-auto rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                        :disabled="busy"
                        @click="saveOutput"
                      >
                        {{ outputForm.id === null ? '创建' : '保存修改' }}
                      </button>
                    </div>
                  </div>

                  <div
                    v-for="output in detail.outputs"
                    :key="output.id"
                    class="space-y-2 rounded-xl border border-slate-200 bg-white/80 p-3"
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="truncate text-sm font-semibold">{{ output.name }}</span>
                      <span
                        class="rounded-full px-2 py-0.5 text-[10px]"
                        :class="output.enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'"
                      >
                        {{ output.enabled ? '启用' : '停用' }}
                      </span>
                      <span class="truncate font-mono text-[11px] text-slate-400">
                        {{ output.pointer || '完整文件' }}{{ output.include_key ? ' (含字段名)' : '' }}
                      </span>
                    </div>
                    <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <button
                        class="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50"
                        @click="previewOutput(output)"
                      >
                        预览
                      </button>
                      <button
                        class="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50"
                        @click="editOutput(output)"
                      >
                        编辑
                      </button>
                      <button
                        class="rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50"
                        @click="toggleOutput(output)"
                      >
                        {{ output.enabled ? '停用' : '启用' }}
                      </button>
                      <button
                        class="rounded-lg border border-rose-200 px-2 py-1 text-rose-600 hover:bg-rose-50"
                        @click="requestAction('delete-output', output.id)"
                      >
                        删除
                      </button>
                      <button
                        class="ml-auto rounded-lg border border-slate-200 px-2 py-1 hover:bg-slate-50"
                        @click="addToken(output)"
                      >
                        新增 Token
                      </button>
                    </div>

                    <div class="space-y-1.5">
                      <div
                        v-for="token in output.tokens"
                        :key="token.id"
                        class="rounded-lg bg-slate-50 px-2.5 py-2 text-[11px]"
                      >
                        <div class="flex flex-wrap items-center gap-2">
                          <span class="font-medium text-slate-700">{{ token.label || 'Token' }}</span>
                          <span
                            class="rounded-full px-1.5 py-0.5 text-[10px]"
                            :class="token.active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'"
                          >
                            {{ token.revoked_at ? '已吊销' : token.active ? '有效' : '已过期' }}
                          </span>
                          <span class="text-slate-400">使用于 {{ formatTime(token.last_used_at) }}</span>
                        </div>
                        <div class="mt-1 flex flex-wrap items-center gap-1.5">
                          <span class="min-w-0 flex-1 truncate font-mono text-slate-500">
                            {{ tokenDisplay(token.token, token.id) }}
                          </span>
                          <button class="rounded border border-slate-200 bg-white px-1.5 py-0.5" @click="toggleReveal(token.id)">
                            {{ revealed.has(token.id) ? '隐藏' : '显示' }}
                          </button>
                          <button class="rounded border border-slate-200 bg-white px-1.5 py-0.5" @click="copyText(token.url)">
                            复制 URL
                          </button>
                          <button
                            class="rounded border border-slate-200 bg-white px-1.5 py-0.5"
                            :disabled="!token.active"
                            @click="requestAction('rotate-token', token.id)"
                          >
                            轮换
                          </button>
                          <button
                            class="rounded border border-rose-200 bg-white px-1.5 py-0.5 text-rose-600"
                            :disabled="!token.active"
                            @click="requestAction('revoke-token', token.id)"
                          >
                            吊销
                          </button>
                        </div>
                      </div>
                      <p v-if="output.tokens.length === 0" class="text-[11px] text-slate-400">
                        暂无 Token
                      </p>
                    </div>
                  </div>

                  <div v-if="preview" class="rounded-xl border border-sky-200 bg-sky-50 p-3">
                    <div class="flex items-center justify-between text-xs font-semibold text-sky-800">
                      <span>预览：{{ preview.output.name }}</span>
                      <button class="text-[11px] text-sky-600" @click="preview = null">关闭</button>
                    </div>
                    <pre class="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white/80 p-2 font-mono text-[11px] text-slate-700">{{ preview.data.content }}</pre>
                  </div>
                </div>

                <div v-else class="max-h-[62vh] space-y-3 overflow-y-auto p-3 xl:max-h-none xl:min-h-0 xl:flex-1">
                  <div class="space-y-2 rounded-xl border border-slate-200 bg-white/80 p-3">
                    <div class="flex flex-wrap items-center gap-2 text-[11px]">
                      <select v-model.number="diffFrom" class="rounded-lg border border-slate-200 px-2 py-1">
                        <option :value="null">选择旧版本</option>
                        <option v-for="rev in revisions" :key="rev.id" :value="rev.id">
                          #{{ rev.revision_no }} · {{ rev.is_valid ? '有效' : '无效' }}
                        </option>
                      </select>
                      <span class="text-slate-400">→</span>
                      <select v-model.number="diffTo" class="rounded-lg border border-slate-200 px-2 py-1">
                        <option :value="null">选择新版本</option>
                        <option v-for="rev in revisions" :key="rev.id" :value="rev.id">
                          #{{ rev.revision_no }} · {{ rev.is_valid ? '有效' : '无效' }}
                        </option>
                      </select>
                      <button class="rounded-lg bg-slate-900 px-3 py-1 text-white" @click="runDiff">对比</button>
                    </div>
                    <pre v-if="diffText" class="max-h-56 overflow-auto whitespace-pre rounded-lg bg-slate-900 p-2 font-mono text-[11px] text-slate-100">{{ diffText }}</pre>
                  </div>

                  <div
                    v-for="rev in revisions"
                    :key="rev.id"
                    class="rounded-xl border border-slate-200 bg-white/80 p-3 text-xs"
                  >
                    <div class="flex flex-wrap items-center gap-2">
                      <span class="font-semibold">#{{ rev.revision_no }}</span>
                      <span
                        class="rounded-full px-1.5 py-0.5 text-[10px]"
                        :class="rev.is_valid ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'"
                      >
                        {{ rev.is_valid ? '有效' : '无效' }}
                      </span>
                      <span v-if="rev.is_head" class="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-700">head</span>
                      <span v-if="rev.is_active" class="rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700">active</span>
                      <span class="text-slate-400">{{ formatTime(rev.created_at) }}</span>
                    </div>
                    <p v-if="rev.note" class="mt-1 text-slate-500">{{ rev.note }}</p>
                    <div class="mt-1.5 flex gap-1.5">
                      <button class="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50" @click="showRevision(rev)">
                        查看
                      </button>
                      <button
                        class="rounded border border-slate-200 px-2 py-0.5 hover:bg-slate-50"
                        :disabled="rev.is_head"
                        @click="requestAction('restore', rev.id)"
                      >
                        恢复
                      </button>
                    </div>
                  </div>

                  <div v-if="viewingRevision" class="rounded-xl border border-sky-200 bg-white/90 p-3">
                    <div class="flex items-center justify-between text-xs font-semibold text-sky-800">
                      <span>版本 #{{ viewingRevision.revision_no }} 内容</span>
                      <button class="text-[11px] text-sky-600" @click="viewingRevision = null">关闭</button>
                    </div>
                    <pre class="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-50 p-2 font-mono text-[11px] text-slate-700">{{ viewingRevision.content }}</pre>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </main>
      </div>
    </div>
  </div>
</template>
