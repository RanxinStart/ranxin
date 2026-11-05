<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  History,
  Info,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Rocket,
  RotateCw,
  Save,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-vue-next'
import { useConfirm } from '@/composables/useConfirm'
import CodeEditor from './CodeEditor.vue'
import { cfgApi, clearToken, getToken, isUnauthorized, login } from './api'
import type {
  ImportResult,
  Issue,
  Layout,
  Profile,
  ProfileVersion,
  RuleItem,
  Snippet,
  SnippetKind,
  SnippetVersion,
  TokenView,
} from './types'

const BUILTIN_POLICIES = ['DIRECT', 'REJECT', 'REJECT-DROP', 'PASS', 'GLOBAL']
const TABS = [
  { id: 'snippets', label: '片段库' },
  { id: 'profiles', label: '配置组装' },
  { id: 'tokens', label: '访问令牌' },
  { id: 'import', label: '导入' },
] as const
type TabId = (typeof TABS)[number]['id']

interface EditableRule {
  mode: 'line' | 'ruleset'
  line: string
  ruleset: string
  policy: string
}

const authed = ref(Boolean(getToken()))
const loginForm = reactive({ username: '', password: '' })
const loginBusy = ref(false)
const loginError = ref('')

const activeTab = ref<TabId>('snippets')
const loading = ref(false)
const busy = ref(false)
const errorMsg = ref('')
const notice = ref('')

const snippets = ref<Snippet[]>([])
const profiles = ref<Profile[]>([])
const tokens = ref<TokenView[]>([])

function flash(message: string) {
  notice.value = message
  errorMsg.value = ''
  window.setTimeout(() => {
    if (notice.value === message) notice.value = ''
  }, 4000)
}

function handleError(error: any) {
  if (isUnauthorized(error)) {
    authed.value = false
    loginError.value = '登录已过期，请重新登录'
  }
  errorMsg.value = error?.message || '请求失败'
}

async function doLogin() {
  loginBusy.value = true
  loginError.value = ''
  try {
    await login(loginForm.username, loginForm.password)
    authed.value = true
    loginForm.password = ''
    await loadAll()
  } catch (error: any) {
    loginError.value = error.response?.data?.error || error.message || '登录失败'
  } finally {
    loginBusy.value = false
  }
}

function doLogout() {
  clearToken()
  authed.value = false
}

async function loadAll() {
  loading.value = true
  errorMsg.value = ''
  try {
    const [snippetList, profileList, tokenList] = await Promise.all([
      cfgApi.get('/snippets'),
      cfgApi.get('/profiles'),
      cfgApi.get('/tokens'),
    ])
    snippets.value = snippetList as unknown as Snippet[]
    profiles.value = profileList as unknown as Profile[]
    tokens.value = tokenList as unknown as TokenView[]
  } catch (error: any) {
    handleError(error)
  } finally {
    loading.value = false
  }
}

// ============================================================
// 片段
// ============================================================

const snippetForm = reactive({
  id: null as number | null,
  kind: 'ruleset' as SnippetKind,
  name: '',
  description: '',
  tagsText: '',
  content: '',
  note: '',
  allowSensitive: false,
})
const snippetVersions = ref<SnippetVersion[]>([])
const versionPanelOpen = ref(false)

const snippetsByKind = computed(() => {
  const map: Record<string, Snippet[]> = { ruleset: [], dns: [], groups: [], raw: [] }
  for (const snippet of snippets.value) {
    map[snippet.kind]?.push(snippet)
  }
  return map
})

function selectSnippet(snippet: Snippet) {
  snippetForm.id = snippet.id
  snippetForm.kind = snippet.kind
  snippetForm.name = snippet.name
  snippetForm.description = snippet.description
  snippetForm.tagsText = snippet.tags.join(', ')
  snippetForm.content = snippet.content
  snippetForm.note = ''
  snippetForm.allowSensitive = false
  snippetVersions.value = []
  versionPanelOpen.value = false
}

function newSnippet() {
  snippetForm.id = null
  snippetForm.kind = activeTab.value === 'snippets' ? 'ruleset' : 'ruleset'
  snippetForm.name = ''
  snippetForm.description = ''
  snippetForm.tagsText = ''
  snippetForm.content = 'payload:\n  - DOMAIN-SUFFIX,example.com\n'
  snippetForm.note = '创建'
  snippetForm.allowSensitive = false
  snippetVersions.value = []
  versionPanelOpen.value = false
}

async function saveSnippet() {
  busy.value = true
  errorMsg.value = ''
  try {
    const payload = {
      kind: snippetForm.kind,
      name: snippetForm.name,
      description: snippetForm.description,
      content: snippetForm.content,
      tags: snippetForm.tagsText
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean),
      note: snippetForm.note,
      allow_sensitive: snippetForm.allowSensitive,
    }
    const saved = (snippetForm.id
      ? await cfgApi.put(`/snippets/${snippetForm.id}`, payload)
      : await cfgApi.post('/snippets', payload)) as unknown as Snippet
    snippetForm.id = saved.id
    await loadAll()
    selectSnippet(saved)
    flash('片段已保存')
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function deleteSnippet() {
  if (!snippetForm.id) return
  const ok = await useConfirm({
    title: '删除片段',
    message: `确认删除片段「${snippetForm.name}」？被配置引用时将无法删除。`,
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  busy.value = true
  try {
    await cfgApi.delete(`/snippets/${snippetForm.id}`)
    newSnippet()
    await loadAll()
    flash('片段已删除')
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function loadSnippetVersions() {
  if (!snippetForm.id) return
  try {
    snippetVersions.value = (await cfgApi.get(
      `/snippets/${snippetForm.id}/versions`
    )) as unknown as SnippetVersion[]
    versionPanelOpen.value = true
  } catch (error: any) {
    handleError(error)
  }
}

async function restoreSnippetVersion(version: SnippetVersion) {
  const ok = await useConfirm({
    title: '回滚片段',
    message: `恢复到版本 #${version.id}？当前内容会保留为历史版本。`,
    confirmText: '回滚',
    variant: 'warning',
  })
  if (!ok || !snippetForm.id) return
  try {
    const restored = (await cfgApi.post(`/snippets/${snippetForm.id}/rollback`, {
      version_id: version.id,
      note: `回滚到 #${version.id}`,
    })) as unknown as Snippet
    selectSnippet(restored)
    await loadAll()
    await loadSnippetVersions()
    flash('片段已回滚')
  } catch (error: any) {
    handleError(error)
  }
}

// ============================================================
// 配置
// ============================================================

function emptyLayout(): Layout {
  return { header: null, dns: null, groups: [], providers: [], rules: [] }
}

const selectedProfileId = ref<number | null>(null)
const profileForm = reactive({ name: '', format: 'clash', note: '' })
const draft = ref<Layout>(emptyLayout())
const ruleRows = ref<EditableRule[]>([])
const variables = ref<Array<{ key: string; value: string }>>([])
const rendered = ref('')
const issues = ref<Issue[]>([])
const profileVersions = ref<ProfileVersion[]>([])
const diffText = ref('')
const outputMode = ref<'render' | 'validate'>('render')
const versionsOpen = ref(false)

const rulesetSnippets = computed(() => snippetsByKind.value.ruleset || [])
const groupSnippets = computed(() => snippetsByKind.value.groups || [])
const rawSnippets = computed(() => snippetsByKind.value.raw || [])
const dnsSnippets = computed(() => snippetsByKind.value.dns || [])

const groupNames = computed(() => {
  const names: string[] = []
  for (const reference of draft.value.groups) {
    const snippet = snippets.value.find((s) => s.name === reference.snippet)
    if (!snippet) continue
    for (const line of snippet.content.split('\n')) {
      const match = line.match(/-?\s*name:\s*(.*)/)
      if (match) {
        const name = match[1].trim().replace(/^["']|["']$/g, '')
        if (name && !names.includes(name)) names.push(name)
      }
    }
  }
  return names
})

const policyOptions = computed(() => [...new Set([...groupNames.value, ...BUILTIN_POLICIES])])

const headerName = computed({
  get: () => draft.value.header?.snippet || '',
  set: (value: string) => {
    draft.value.header = value ? { snippet: value } : null
  },
})

const dnsName = computed({
  get: () => draft.value.dns?.snippet || '',
  set: (value: string) => {
    draft.value.dns = value ? { snippet: value } : null
  },
})

const isGroupSelected = (name: string) =>
  draft.value.groups.some((reference) => reference.snippet === name)

function toggleGroup(name: string) {
  if (isGroupSelected(name)) {
    draft.value.groups = draft.value.groups.filter((reference) => reference.snippet !== name)
  } else {
    draft.value.groups.push({ snippet: name })
  }
}

const layoutPayload = computed<Layout>(() => {
  const rulesets: string[] = []
  for (const item of ruleRows.value) {
    if (item.mode === 'ruleset' && item.ruleset && !rulesets.includes(item.ruleset)) {
      rulesets.push(item.ruleset)
    }
  }
  const rules: RuleItem[] = ruleRows.value.map((item) =>
    item.mode === 'line'
      ? { line: item.line }
      : { ruleset: item.ruleset, policy: item.policy }
  )
  return {
    header: draft.value.header ?? null,
    dns: draft.value.dns ?? null,
    groups: [...draft.value.groups],
    providers: rulesets,
    rules,
  }
})

const variablesPayload = computed<Record<string, string>>(() => {
  const result: Record<string, string> = {}
  for (const item of variables.value) {
    if (item.key.trim()) result[item.key.trim()] = item.value
  }
  return result
})

function selectProfile(profile: Profile) {
  selectedProfileId.value = profile.id
  profileForm.name = profile.name
  profileForm.format = profile.format
  profileForm.note = ''
  draft.value = JSON.parse(JSON.stringify(profile.layout || emptyLayout())) as Layout
  draft.value.groups ||= []
  draft.value.rules ||= []
  ruleRows.value = (draft.value.rules || []).map((item) =>
    'line' in item
      ? { mode: 'line', line: item.line, ruleset: '', policy: '' }
      : {
          mode: 'ruleset',
          line: '',
          ruleset: item.ruleset,
          policy: item.policy,
        }
  )
  variables.value = Object.entries(profile.variables || {}).map(([key, value]) => ({
    key,
    value: String(value),
  }))
  rendered.value = ''
  issues.value = []
  profileVersions.value = []
  diffText.value = ''
  versionsOpen.value = false
}

function newProfile() {
  selectedProfileId.value = null
  profileForm.name = ''
  profileForm.note = '创建'
  draft.value = emptyLayout()
  ruleRows.value = []
  variables.value = []
  rendered.value = ''
  issues.value = []
  profileVersions.value = []
  diffText.value = ''
  versionsOpen.value = false
}

async function saveProfile() {
  if (!profileForm.name.trim()) {
    errorMsg.value = '请填写配置名称'
    return
  }
  busy.value = true
  errorMsg.value = ''
  try {
    const payload = {
      name: profileForm.name,
      format: profileForm.format,
      layout: layoutPayload.value,
      variables: variablesPayload.value,
      note: profileForm.note,
    }
    const saved = (selectedProfileId.value
      ? await cfgApi.put(`/profiles/${selectedProfileId.value}`, payload)
      : await cfgApi.post('/profiles', payload)) as unknown as Profile
    await loadAll()
    selectProfile(saved)
    flash('配置已保存，并生成新版本')
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function deleteProfile() {
  if (!selectedProfileId.value) return
  const ok = await useConfirm({
    title: '删除配置',
    message: `确认删除配置「${profileForm.name}」及其全部版本？`,
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await cfgApi.delete(`/profiles/${selectedProfileId.value}`)
    newProfile()
    await loadAll()
    flash('配置已删除')
  } catch (error: any) {
    handleError(error)
  }
}

async function preview(mode: 'render' | 'validate') {
  if (!selectedProfileId.value) {
    errorMsg.value = '请先保存配置后再渲染/校验'
    return
  }
  outputMode.value = mode
  busy.value = true
  errorMsg.value = ''
  try {
    const result = (await cfgApi.post(`/profiles/${selectedProfileId.value}/${mode}`, {
      layout: layoutPayload.value,
      variables: variablesPayload.value,
    })) as unknown as { rendered: string; issues?: Issue[] }
    rendered.value = result.rendered
    issues.value = result.issues || []
    if (mode === 'validate') {
      const errors = issues.value.filter((issue) => issue.severity === 'error').length
      flash(errors ? `校验发现 ${errors} 个错误` : '校验通过')
    }
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function publishProfile() {
  if (!selectedProfileId.value) return
  const ok = await useConfirm({
    title: '发布配置',
    message: '发布后将更新公开地址输出的内容，确认发布当前保存的配置？',
    confirmText: '发布',
    variant: 'info',
  })
  if (!ok) return
  busy.value = true
  try {
    const result = (await cfgApi.post(`/profiles/${selectedProfileId.value}/publish`)) as any
    issues.value = result.issues || []
    if (result.published) {
      flash('发布成功')
    } else {
      errorMsg.value = '存在校验错误，未发布'
    }
    await loadProfileVersions()
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function loadProfileVersions() {
  if (!selectedProfileId.value) return
  try {
    profileVersions.value = (await cfgApi.get(
      `/profiles/${selectedProfileId.value}/versions`
    )) as unknown as ProfileVersion[]
    versionsOpen.value = true
  } catch (error: any) {
    handleError(error)
  }
}

async function showDiff(version: ProfileVersion) {
  if (!selectedProfileId.value) return
  try {
    const result = (await cfgApi.get(
      `/profiles/${selectedProfileId.value}/versions/${version.id}/diff`
    )) as any
    diffText.value = result.diff || '内容一致'
    rendered.value = version.rendered
    outputMode.value = 'render'
  } catch (error: any) {
    handleError(error)
  }
}

async function restoreProfileVersion(version: ProfileVersion) {
  const ok = await useConfirm({
    title: '回滚并发布',
    message: `回滚到版本 #${version.id} 并重新发布？`,
    confirmText: '回滚',
    variant: 'warning',
  })
  if (!ok || !selectedProfileId.value) return
  try {
    await cfgApi.post(`/profiles/${selectedProfileId.value}/rollback`, {
      version_id: version.id,
      note: `回滚到 #${version.id}`,
    })
    await loadAll()
    const profile = profiles.value.find((item) => item.id === selectedProfileId.value)
    if (profile) selectProfile(profile)
    flash('已回滚并发布')
  } catch (error: any) {
    handleError(error)
  }
}

function addRuleLine() {
  ruleRows.value.push({ mode: 'line', line: '', ruleset: '', policy: '' })
}

function addRuleSet() {
  ruleRows.value.push({
    mode: 'ruleset',
    line: '',
    ruleset: rulesetSnippets.value[0]?.name || '',
    policy: policyOptions.value[0] || 'DIRECT',
  })
}

function setRuleMode(index: number, mode: string) {
  const row = ruleRows.value[index]
  row.mode = mode === 'line' ? 'line' : 'ruleset'
  if (row.mode === 'line' && !row.line) {
    row.line = ''
  }
  if (row.mode === 'ruleset' && !row.ruleset) {
    row.ruleset = rulesetSnippets.value[0]?.name || ''
  }
  if (row.mode === 'ruleset' && !row.policy) {
    row.policy = policyOptions.value[0] || 'DIRECT'
  }
}

function moveRule(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= ruleRows.value.length) return
  const items = ruleRows.value
  ;[items[index], items[target]] = [items[target], items[index]]
}

function removeRule(index: number) {
  ruleRows.value.splice(index, 1)
}

function addVariable() {
  variables.value.push({ key: '', value: '' })
}

// ============================================================
// Token
// ============================================================

const tokenForm = reactive({
  scope_type: 'profile' as 'profile' | 'snippet',
  scope_id: '' as string | number,
  label: '',
  expires_at: '',
})
const generatedToken = ref('')

const scopeOptions = computed(() =>
  tokenForm.scope_type === 'profile'
    ? profiles.value.map((profile) => ({ id: profile.id, name: profile.name }))
    : snippets.value.map((snippet) => ({ id: snippet.id, name: `${snippet.name} (${snippet.kind})` }))
)

function scopeName(token: TokenView): string {
  if (token.scope_type === 'profile') {
    return profiles.value.find((profile) => profile.id === token.scope_id)?.name || `#${token.scope_id}`
  }
  return snippets.value.find((snippet) => snippet.id === token.scope_id)?.name || `#${token.scope_id}`
}

function publicUrl(scopeType: 'profile' | 'snippet', token: string) {
  const prefix = scopeType === 'profile' ? 'p' : 'r'
  return `${window.location.origin}/cfg/${prefix}/${token}.yaml`
}

async function createToken() {
  if (!tokenForm.scope_id) {
    errorMsg.value = '请选择令牌绑定的对象'
    return
  }
  busy.value = true
  try {
    const result = (await cfgApi.post('/tokens', {
      scope_type: tokenForm.scope_type,
      scope_id: Number(tokenForm.scope_id),
      label: tokenForm.label,
      expires_at: tokenForm.expires_at ? new Date(tokenForm.expires_at).toISOString() : null,
    })) as any
    generatedToken.value = result.token
    tokenForm.label = ''
    await loadAll()
    flash('令牌已创建，请立即复制保存')
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

async function copyToken(token: string) {
  await navigator.clipboard.writeText(token)
  flash('令牌已复制')
}

async function revokeToken(token: TokenView) {
  const ok = await useConfirm({
    title: '吊销令牌',
    message: `吊销后引用该令牌的地址立即失效，确认吊销「${token.label || scopeName(token)}」？`,
    confirmText: '吊销',
    variant: 'danger',
  })
  if (!ok) return
  try {
    await cfgApi.post(`/tokens/${token.id}/revoke`)
    await loadAll()
    flash('令牌已吊销')
  } catch (error: any) {
    handleError(error)
  }
}

async function rotateToken(token: TokenView) {
  const ok = await useConfirm({
    title: '轮换令牌',
    message: '轮换会吊销旧令牌并生成新令牌，确认继续？',
    confirmText: '轮换',
    variant: 'warning',
  })
  if (!ok) return
  try {
    const result = (await cfgApi.post(`/tokens/${token.id}/rotate`)) as any
    generatedToken.value = result.token
    await loadAll()
    flash('令牌已轮换，请更新引用地址')
  } catch (error: any) {
    handleError(error)
  }
}

// ============================================================
// 导入
// ============================================================

const importText = ref('')
const importResult = ref<ImportResult | null>(null)
const importWarnings = ref<string[]>([])

async function runImport() {
  if (!importText.value.trim()) return
  busy.value = true
  errorMsg.value = ''
  try {
    const result = (await cfgApi.post('/import', {
      format: 'clash',
      text: importText.value,
    })) as unknown as ImportResult
    importResult.value = result
    importWarnings.value = result.warnings || []
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

function uniqueSnippetName(base: string, used: Set<string>): string {
  let name = base
  let index = 2
  while (used.has(name)) {
    name = `${base}-${index}`
    index += 1
  }
  used.add(name)
  return name
}

async function applyImport() {
  if (!importResult.value) return
  const ok = await useConfirm({
    title: '导入配置',
    message: `将创建 ${importResult.value.snippets.length} 个片段和 1 个配置，确认导入？`,
    confirmText: '导入',
    variant: 'info',
  })
  if (!ok) return
  busy.value = true
  try {
    const used = new Set(snippets.value.map((snippet) => snippet.name))
    const rename = new Map<string, string>()
    for (const suggestion of importResult.value.snippets) {
      const name = uniqueSnippetName(suggestion.suggested_name, used)
      rename.set(suggestion.suggested_name, name)
      await cfgApi.post('/snippets', {
        kind: suggestion.kind,
        name,
        description: '由 Clash 模板导入',
        content: suggestion.content,
        tags: ['imported'],
      })
    }
    const layout = JSON.parse(JSON.stringify(importResult.value.layout)) as Layout
    if (layout.header?.snippet) layout.header.snippet = rename.get(layout.header.snippet) || layout.header.snippet
    if (layout.dns?.snippet) layout.dns.snippet = rename.get(layout.dns.snippet) || layout.dns.snippet
    layout.groups = (layout.groups || []).map((reference) => ({
      snippet: rename.get(reference.snippet) || reference.snippet,
    }))
    layout.providers = (layout.providers || []).map((name) => rename.get(name) || name)
    layout.rules = (layout.rules || []).map((item) =>
      'ruleset' in item ? { ...item, ruleset: rename.get(item.ruleset) || item.ruleset } : item
    )

    const profileName = `导入配置-${new Date().toISOString().slice(0, 16).replace('T', '-')}`
    await cfgApi.post('/profiles', {
      name: profileName,
      format: 'clash',
      layout,
      variables: {},
    })
    importResult.value = null
    importText.value = ''
    await loadAll()
    flash('导入完成，请到「配置组装」校验并发布')
  } catch (error: any) {
    handleError(error)
  } finally {
    busy.value = false
  }
}

function severityClass(severity: string) {
  if (severity === 'error') return 'text-rose-600 bg-rose-50 border-rose-200'
  if (severity === 'warning') return 'text-amber-700 bg-amber-50 border-amber-200'
  return 'text-sky-700 bg-sky-50 border-sky-200'
}

onMounted(async () => {
  if (authed.value) await loadAll()
})
</script>

<template>
  <div class="text-gray-800">
    <!-- 登录门禁 -->
    <div v-if="!authed" class="max-w-md mx-auto py-10">
      <div class="rounded-3xl border border-white/60 bg-white/70 backdrop-blur-xl p-8 shadow-glass">
        <div class="flex items-center gap-3 mb-6">
          <div class="w-10 h-10 rounded-full bg-sakura/30 flex items-center justify-center">
            <KeyRound class="w-5 h-5 text-text-pink" />
          </div>
          <div>
            <h3 class="font-bold text-lg">ConfigHub 需要登录</h3>
            <p class="text-xs text-text-sub">使用 ranxin-control 统一账号</p>
          </div>
        </div>
        <form class="space-y-3" @submit.prevent="doLogin">
          <input
            v-model="loginForm.username"
            class="w-full px-4 py-2.5 rounded-xl border border-white/70 bg-white/80 outline-none focus:border-sakura"
            placeholder="用户名"
            autocomplete="username"
          />
          <input
            v-model="loginForm.password"
            type="password"
            class="w-full px-4 py-2.5 rounded-xl border border-white/70 bg-white/80 outline-none focus:border-sakura"
            placeholder="密码"
            autocomplete="current-password"
          />
          <p v-if="loginError" class="text-sm text-rose-600">{{ loginError }}</p>
          <button
            type="submit"
            :disabled="loginBusy"
            class="w-full py-2.5 rounded-full bg-sakura hover:bg-sakura-deep text-white font-bold transition disabled:opacity-60"
          >
            {{ loginBusy ? '登录中...' : '登录' }}
          </button>
        </form>
      </div>
    </div>

    <div v-else class="space-y-4">
      <!-- 顶栏 -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap gap-2">
          <button
            v-for="tab in TABS"
            :key="tab.id"
            class="px-4 py-1.5 rounded-full text-sm font-bold border transition"
            :class="
              activeTab === tab.id
                ? 'bg-sakura text-white border-sakura shadow-sakura-glow'
                : 'bg-white/60 text-text-sub border-white/70 hover:border-sakura'
            "
            @click="activeTab = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>
        <div class="flex items-center gap-2">
          <button class="cfg-icon-btn" title="刷新" :disabled="loading" @click="loadAll">
            <RefreshCw class="w-4 h-4" />
          </button>
          <button class="cfg-icon-btn" title="退出登录" @click="doLogout">
            <LogOut class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        v-if="errorMsg"
        class="rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-2.5 text-sm text-rose-700"
      >
        {{ errorMsg }}
      </div>
      <div
        v-if="notice"
        class="rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-2.5 text-sm text-emerald-700"
      >
        {{ notice }}
      </div>

      <!-- 片段库 -->
      <section v-if="activeTab === 'snippets'" class="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-sm">片段</h3>
            <button class="cfg-text-btn" @click="newSnippet">
              <Plus class="w-4 h-4" /> 新建
            </button>
          </div>
          <div class="space-y-4 max-h-[620px] overflow-y-auto pr-1">
            <div v-for="(list, kind) in snippetsByKind" :key="kind">
              <div v-if="list.length" class="text-[11px] uppercase tracking-wide text-text-sub mb-1">
                {{ kind }}
              </div>
              <button
                v-for="snippet in list"
                :key="snippet.id"
                class="w-full text-left px-3 py-2 rounded-xl mb-1 transition border"
                :class="
                  snippetForm.id === snippet.id
                    ? 'bg-sakura/20 border-sakura/60'
                    : 'bg-white/40 border-transparent hover:border-sakura/40'
                "
                @click="selectSnippet(snippet)"
              >
                <div class="text-sm font-semibold truncate">{{ snippet.name }}</div>
                <div class="text-[11px] text-text-sub truncate">
                  {{ snippet.description || '无描述' }}
                </div>
              </button>
            </div>
            <p v-if="!snippets.length" class="text-xs text-text-sub">还没有片段，先新建一个。</p>
          </div>
        </aside>

        <div class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4 space-y-3">
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="cfg-field">
              <span>名称</span>
              <input v-model="snippetForm.name" class="cfg-input" placeholder="例如 claude-ai" />
            </label>
            <label class="cfg-field">
              <span>类型</span>
              <select v-model="snippetForm.kind" class="cfg-input">
                <option value="ruleset">ruleset（规则集）</option>
                <option value="dns">dns（DNS 段）</option>
                <option value="groups">groups（策略组）</option>
                <option value="raw">raw（原样插入）</option>
              </select>
            </label>
            <label class="cfg-field">
              <span>描述</span>
              <input v-model="snippetForm.description" class="cfg-input" placeholder="用途说明" />
            </label>
            <label class="cfg-field">
              <span>标签（逗号分隔）</span>
              <input v-model="snippetForm.tagsText" class="cfg-input" placeholder="ai, global" />
            </label>
          </div>

          <div class="flex items-center justify-between">
            <div class="text-xs text-text-sub">
              {{ snippetForm.id ? `片段 #${snippetForm.id}` : '新片段' }}
            </div>
            <label class="flex items-center gap-2 text-xs text-text-sub">
              <input v-model="snippetForm.allowSensitive" type="checkbox" />
              忽略敏感信息检测
            </label>
          </div>

          <CodeEditor v-model="snippetForm.content" min-height="360px" />

          <div class="flex flex-wrap items-center gap-2">
            <button class="cfg-primary-btn" :disabled="busy" @click="saveSnippet">
              <Save class="w-4 h-4" /> 保存
            </button>
            <button class="cfg-secondary-btn" :disabled="!snippetForm.id" @click="loadSnippetVersions">
              <History class="w-4 h-4" /> 历史版本
            </button>
            <button
              class="cfg-secondary-btn"
              :disabled="!snippetForm.id || busy"
              @click="deleteSnippet"
            >
              <Trash2 class="w-4 h-4" /> 删除
            </button>
          </div>

          <div v-if="versionPanelOpen" class="rounded-2xl border border-white/60 bg-white/50 p-3">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold">历史版本</h4>
              <button class="cfg-text-btn" @click="versionPanelOpen = false">收起</button>
            </div>
            <div v-if="!snippetVersions.length" class="text-xs text-text-sub">暂无版本</div>
            <div
              v-for="version in snippetVersions"
              :key="version.id"
              class="flex items-center justify-between gap-3 py-2 border-b border-white/60 last:border-none"
            >
              <div class="min-w-0">
                <div class="text-xs font-semibold">
                  #{{ version.id }} · {{ new Date(version.created_at).toLocaleString() }}
                </div>
                <div class="text-[11px] text-text-sub truncate">{{ version.note || '无备注' }}</div>
              </div>
              <button class="cfg-text-btn shrink-0" @click="restoreSnippetVersion(version)">
                <RotateCw class="w-3.5 h-3.5" /> 回滚
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- 配置组装 -->
      <section v-if="activeTab === 'profiles'" class="grid gap-4 lg:grid-cols-[260px_1fr]">
        <aside class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-bold text-sm">配置</h3>
            <button class="cfg-text-btn" @click="newProfile">
              <Plus class="w-4 h-4" /> 新建
            </button>
          </div>
          <div class="space-y-1 max-h-[620px] overflow-y-auto pr-1">
            <button
              v-for="profile in profiles"
              :key="profile.id"
              class="w-full text-left px-3 py-2 rounded-xl transition border"
              :class="
                selectedProfileId === profile.id
                  ? 'bg-sakura/20 border-sakura/60'
                  : 'bg-white/40 border-transparent hover:border-sakura/40'
              "
              @click="selectProfile(profile)"
            >
              <div class="text-sm font-semibold truncate">{{ profile.name }}</div>
              <div class="text-[11px] text-text-sub">
                {{ profile.format }} · {{ new Date(profile.updated_at).toLocaleDateString() }}
              </div>
            </button>
            <p v-if="!profiles.length" class="text-xs text-text-sub">还没有配置。</p>
          </div>
        </aside>

        <div class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4 space-y-4">
          <div class="grid gap-3 sm:grid-cols-3">
            <label class="cfg-field">
              <span>配置名称</span>
              <input v-model="profileForm.name" class="cfg-input" placeholder="例如 我的 Clash 配置" />
            </label>
            <label class="cfg-field">
              <span>格式</span>
              <select v-model="profileForm.format" class="cfg-input">
                <option value="clash">Clash</option>
              </select>
            </label>
            <label class="cfg-field">
              <span>版本备注</span>
              <input v-model="profileForm.note" class="cfg-input" placeholder="本次修改说明" />
            </label>
          </div>

          <div class="grid gap-3 sm:grid-cols-2">
            <label class="cfg-field">
              <span>Header 片段</span>
              <select v-model="headerName" class="cfg-input">
                <option value="">不插入</option>
                <option v-for="snippet in rawSnippets" :key="snippet.id" :value="snippet.name">
                  {{ snippet.name }}
                </option>
              </select>
            </label>
            <label class="cfg-field">
              <span>DNS 片段</span>
              <select v-model="dnsName" class="cfg-input">
                <option value="">不插入</option>
                <option v-for="snippet in dnsSnippets" :key="snippet.id" :value="snippet.name">
                  {{ snippet.name }}
                </option>
              </select>
            </label>
          </div>

          <div>
            <div class="text-xs font-bold text-text-sub mb-2">策略组片段（按顺序输出）</div>
            <div class="flex flex-wrap gap-2">
              <label
                v-for="snippet in groupSnippets"
                :key="snippet.id"
                class="px-3 py-1.5 rounded-full text-xs border cursor-pointer transition"
                :class="
                  isGroupSelected(snippet.name)
                    ? 'bg-sakura/30 border-sakura/70 text-text-pink font-bold'
                    : 'bg-white/50 border-white/70 text-text-sub'
                "
              >
                <input
                  type="checkbox"
                  class="hidden"
                  :checked="isGroupSelected(snippet.name)"
                  @change="toggleGroup(snippet.name)"
                />
                {{ snippet.name }}
              </label>
              <p v-if="!groupSnippets.length" class="text-xs text-text-sub">没有 groups 类型片段</p>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="text-xs font-bold text-text-sub">规则顺序</div>
              <div class="flex gap-2">
                <button class="cfg-text-btn" @click="addRuleSet">
                  <Plus class="w-3.5 h-3.5" /> 规则集
                </button>
                <button class="cfg-text-btn" @click="addRuleLine">
                  <Plus class="w-3.5 h-3.5" /> 直接规则
                </button>
              </div>
            </div>
            <div class="space-y-2">
              <div
                v-for="(item, index) in ruleRows"
                :key="index"
                class="flex flex-wrap items-center gap-2 rounded-xl border border-white/70 bg-white/45 px-3 py-2"
              >
                <select
                  class="cfg-input !w-auto"
                  :value="item.mode"
                  @change="setRuleMode(index, $event.target.value)"
                >
                  <option value="ruleset">规则集</option>
                  <option value="line">直接规则</option>
                </select>
                <template v-if="item.mode === 'ruleset'">
                  <select v-model="item.ruleset" class="cfg-input !w-auto min-w-[150px]">
                    <option v-for="snippet in rulesetSnippets" :key="snippet.id" :value="snippet.name">
                      {{ snippet.name }}
                    </option>
                  </select>
                  <span class="text-xs text-text-sub">→</span>
                  <select v-model="item.policy" class="cfg-input !w-auto min-w-[130px]">
                    <option v-for="policy in policyOptions" :key="policy" :value="policy">
                      {{ policy }}
                    </option>
                  </select>
                </template>
                <input
                  v-else
                  v-model="item.line"
                  class="cfg-input flex-1 min-w-[220px]"
                  placeholder="例如 DOMAIN-SUFFIX,github.com,DIRECT"
                />
                <div class="flex gap-1 shrink-0">
                  <button class="cfg-icon-btn" title="上移" @click="moveRule(index, -1)">
                    <ChevronUp class="w-3.5 h-3.5" />
                  </button>
                  <button class="cfg-icon-btn" title="下移" @click="moveRule(index, 1)">
                    <ChevronDown class="w-3.5 h-3.5" />
                  </button>
                  <button class="cfg-icon-btn" title="删除" @click="removeRule(index)">
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p v-if="!ruleRows.length" class="text-xs text-text-sub">
                还没有规则，至少需要一条 MATCH 兜底。
              </p>
            </div>
          </div>

          <div>
            <div class="flex items-center justify-between mb-2">
              <div class="text-xs font-bold text-text-sub">变量（渲染期替换 ${var}）</div>
              <button class="cfg-text-btn" @click="addVariable">
                <Plus class="w-3.5 h-3.5" /> 添加
              </button>
            </div>
            <div class="space-y-2">
              <div
                v-for="(variable, index) in variables"
                :key="index"
                class="flex items-center gap-2"
              >
                <input v-model="variable.key" class="cfg-input !w-40" placeholder="名称" />
                <input v-model="variable.value" class="cfg-input flex-1" placeholder="值" />
                <button class="cfg-icon-btn" @click="variables.splice(index, 1)">
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button class="cfg-primary-btn" :disabled="busy" @click="saveProfile">
              <Save class="w-4 h-4" /> 保存
            </button>
            <button class="cfg-secondary-btn" :disabled="busy || !selectedProfileId" @click="preview('render')">
              <Wand2 class="w-4 h-4" /> 预览渲染
            </button>
            <button class="cfg-secondary-btn" :disabled="busy || !selectedProfileId" @click="preview('validate')">
              <CheckCircle2 class="w-4 h-4" /> 校验
            </button>
            <button class="cfg-secondary-btn" :disabled="busy || !selectedProfileId" @click="publishProfile">
              <Rocket class="w-4 h-4" /> 发布
            </button>
            <button class="cfg-secondary-btn" :disabled="!selectedProfileId" @click="loadProfileVersions">
              <History class="w-4 h-4" /> 版本
            </button>
            <button
              class="cfg-secondary-btn"
              :disabled="busy || !selectedProfileId"
              @click="deleteProfile"
            >
              <Trash2 class="w-4 h-4" /> 删除
            </button>
          </div>

          <div v-if="issues.length" class="space-y-1.5">
            <div
              v-for="issue in issues"
              :key="issue.code + issue.message + (issue.line || 0)"
              class="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
              :class="severityClass(issue.severity)"
            >
              <AlertTriangle v-if="issue.severity !== 'info'" class="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <Info v-else class="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <div>
                <div class="font-bold">{{ issue.code }}</div>
                <div>{{ issue.message }}</div>
                <div v-if="issue.line" class="opacity-70">规则行 {{ issue.line }}</div>
              </div>
            </div>
          </div>

          <div v-if="diffText" class="rounded-2xl border border-white/60 bg-white/50 p-3">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold">版本差异</h4>
              <button class="cfg-text-btn" @click="diffText = ''">收起</button>
            </div>
            <pre class="text-[11px] leading-relaxed whitespace-pre-wrap max-h-48 overflow-auto">{{ diffText }}</pre>
          </div>

          <div v-if="rendered" class="rounded-2xl border border-white/60 bg-white/50 p-3">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold">
                {{ outputMode === 'render' ? '渲染预览' : '渲染并校验结果' }}
              </h4>
            </div>
            <pre class="text-[11px] leading-relaxed whitespace-pre-wrap max-h-[420px] overflow-auto">{{ rendered }}</pre>
          </div>

          <div v-if="versionsOpen" class="rounded-2xl border border-white/60 bg-white/50 p-3">
            <div class="flex items-center justify-between mb-2">
              <h4 class="text-sm font-bold">配置版本</h4>
              <button class="cfg-text-btn" @click="versionsOpen = false">收起</button>
            </div>
            <div
              v-for="version in profileVersions"
              :key="version.id"
              class="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-white/60 last:border-none"
            >
              <div>
                <div class="text-xs font-semibold">
                  #{{ version.id }} · {{ new Date(version.created_at).toLocaleString() }}
                  <span v-if="version.published" class="ml-1 text-emerald-600">已发布</span>
                </div>
                <div class="text-[11px] text-text-sub">{{ version.note || '无备注' }}</div>
              </div>
              <div class="flex gap-2">
                <button class="cfg-text-btn" @click="showDiff(version)">差异</button>
                <button class="cfg-text-btn" @click="restoreProfileVersion(version)">
                  <RotateCw class="w-3.5 h-3.5" /> 回滚
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- 令牌 -->
      <section v-if="activeTab === 'tokens'" class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4 space-y-4">
        <div class="grid gap-3 sm:grid-cols-5">
          <label class="cfg-field">
            <span>绑定类型</span>
            <select v-model="tokenForm.scope_type" class="cfg-input" @change="tokenForm.scope_id = ''">
              <option value="profile">配置（公开输出）</option>
              <option value="snippet">规则集</option>
            </select>
          </label>
          <label class="cfg-field sm:col-span-2">
            <span>绑定对象</span>
            <select v-model="tokenForm.scope_id" class="cfg-input">
              <option value="">选择…</option>
              <option v-for="option in scopeOptions" :key="option.id" :value="option.id">
                {{ option.name }}
              </option>
            </select>
          </label>
          <label class="cfg-field">
            <span>备注</span>
            <input v-model="tokenForm.label" class="cfg-input" placeholder="例如 手机客户端" />
          </label>
          <label class="cfg-field">
            <span>过期时间（可选）</span>
            <input v-model="tokenForm.expires_at" type="datetime-local" class="cfg-input" />
          </label>
        </div>
        <div class="flex items-center gap-2">
          <button class="cfg-primary-btn" :disabled="busy" @click="createToken">
            <KeyRound class="w-4 h-4" /> 创建令牌
          </button>
        </div>

        <div
          v-if="generatedToken"
          class="rounded-2xl border border-amber-200 bg-amber-50/80 p-3 space-y-2"
        >
          <div class="text-xs font-bold text-amber-800">新令牌（仅本次展示，请立即保存）</div>
          <div class="flex flex-wrap items-center gap-2">
            <code class="text-[11px] break-all bg-white/70 rounded-lg px-2 py-1">{{ generatedToken }}</code>
            <button class="cfg-text-btn" @click="copyToken(generatedToken)">
              <Copy class="w-3.5 h-3.5" /> 复制
            </button>
          </div>
          <div class="text-[11px] text-amber-800 break-all">
            地址示例：{{ publicUrl(tokenForm.scope_type, generatedToken) }}
          </div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-xs">
            <thead>
              <tr class="text-left text-text-sub border-b border-white/70">
                <th class="py-2 pr-3">对象</th>
                <th class="py-2 pr-3">备注</th>
                <th class="py-2 pr-3">状态</th>
                <th class="py-2 pr-3">最近使用</th>
                <th class="py-2 pr-3">创建时间</th>
                <th class="py-2">操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="token in tokens" :key="token.id" class="border-b border-white/50 last:border-none">
                <td class="py-2 pr-3">
                  <div class="font-semibold">{{ scopeName(token) }}</div>
                  <div class="text-[11px] text-text-sub">{{ token.scope_type }}</div>
                </td>
                <td class="py-2 pr-3">{{ token.label || '—' }}</td>
                <td class="py-2 pr-3">
                  <span v-if="token.revoked" class="text-rose-600">已吊销</span>
                  <span v-else class="text-emerald-600">有效</span>
                </td>
                <td class="py-2 pr-3 text-text-sub">
                  {{ token.last_used_at ? new Date(token.last_used_at).toLocaleString() : '—' }}
                </td>
                <td class="py-2 pr-3 text-text-sub">
                  {{ new Date(token.created_at).toLocaleString() }}
                </td>
                <td class="py-2">
                  <div class="flex gap-2">
                    <button class="cfg-text-btn" :disabled="token.revoked" @click="revokeToken(token)">
                      <Ban class="w-3.5 h-3.5" /> 吊销
                    </button>
                    <button class="cfg-text-btn" :disabled="token.revoked" @click="rotateToken(token)">
                      <RotateCw class="w-3.5 h-3.5" /> 轮换
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- 导入 -->
      <section v-if="activeTab === 'import'" class="rounded-3xl border border-white/60 bg-white/55 backdrop-blur-xl p-4 space-y-3">
        <div class="flex items-center gap-2">
          <Upload class="w-4 h-4 text-text-pink" />
          <h3 class="text-sm font-bold">导入 Clash 模板</h3>
        </div>
        <p class="text-xs text-text-sub">
          粘贴完整 Clash 配置，系统会提取 dns、proxy-groups 与 rules，并建议拆分规则集。模板中以双花括号包裹的客户端占位符会原样保留。
        </p>
        <textarea
          v-model="importText"
          class="w-full max-w-full min-h-[220px] rounded-2xl border border-white/70 bg-white/70 p-3 text-xs font-mono outline-none focus:border-sakura"
          placeholder="在此粘贴 Clash YAML…"
        />
        <div class="flex items-center gap-2">
          <button class="cfg-primary-btn" :disabled="busy || !importText.trim()" @click="runImport">
            <Wand2 class="w-4 h-4" /> 解析
          </button>
          <button class="cfg-secondary-btn" :disabled="busy || !importResult" @click="applyImport">
            <Upload class="w-4 h-4" /> 一键导入
          </button>
        </div>

        <div v-if="importWarnings.length" class="rounded-2xl border border-amber-200 bg-amber-50/80 p-3">
          <div class="text-xs font-bold text-amber-800 mb-1">提示</div>
          <div v-for="warning in importWarnings" :key="warning" class="text-[11px] text-amber-800">
            · {{ warning }}
          </div>
        </div>

        <div v-if="importResult" class="space-y-3">
          <div class="text-xs font-bold">建议片段（{{ importResult.snippets.length }}）</div>
          <div
            v-for="snippet in importResult.snippets"
            :key="snippet.suggested_name"
            class="rounded-2xl border border-white/60 bg-white/50 p-3"
          >
            <div class="text-xs font-semibold mb-1">
              {{ snippet.suggested_name }} · {{ snippet.kind }}
            </div>
            <pre class="text-[11px] whitespace-pre-wrap max-h-40 overflow-auto">{{ snippet.content }}</pre>
          </div>
          <div class="text-xs text-text-sub">
            导入后请到「配置组装」检查策略组名称、规则顺序并校验发布。
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.cfg-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 11px;
  font-weight: 700;
  color: var(--color-text-sub);
}
.cfg-input {
  width: 100%;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.7);
  background: rgba(255, 255, 255, 0.8);
  color: #334155;
  font-size: 13px;
  font-weight: 400;
  outline: none;
  transition: border-color 160ms ease;
}
.cfg-input:focus {
  border-color: var(--color-sakura);
}
.cfg-primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 9999px;
  background: var(--color-sakura);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  transition: background 160ms ease, opacity 160ms ease;
}
.cfg-primary-btn:hover {
  background: var(--color-sakura-deep);
}
.cfg-primary-btn:disabled {
  opacity: 0.6;
}
.cfg-secondary-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.8);
  color: var(--color-text-main);
  font-size: 13px;
  font-weight: 600;
  transition: border-color 160ms ease, opacity 160ms ease;
}
.cfg-secondary-btn:hover {
  border-color: var(--color-sakura);
}
.cfg-secondary-btn:disabled {
  opacity: 0.5;
}
.cfg-text-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border-radius: 8px;
  color: var(--color-text-pink);
  font-size: 11px;
  font-weight: 700;
  transition: background 160ms ease, opacity 160ms ease;
}
.cfg-text-btn:hover {
  background: rgba(255, 183, 197, 0.15);
}
.cfg-text-btn:disabled {
  opacity: 0.5;
}
.cfg-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.6);
  border: 1px solid rgba(255, 255, 255, 0.7);
  color: var(--color-text-sub);
  transition: border-color 160ms ease, opacity 160ms ease;
}
.cfg-icon-btn:hover {
  border-color: var(--color-sakura);
}
.cfg-icon-btn:disabled {
  opacity: 0.5;
}
</style>
