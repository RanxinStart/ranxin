<script setup lang="ts">
import PageHeading from '../components/PageHeading.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import { RefreshCw, Play, RotateCcw, Eye, Clock, X } from 'lucide-vue-next'
import api, { getConfigVersion } from '../api'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import { diffLines, type DiffLine } from '../utils/diff'

interface ConfigVersion {
  id: number
  version_hash: string
  applied_at: string | null
  applied_by: string | null
  is_active: boolean
  created_at: string
}

interface ConfigVersionDetail {
  id: number
  project_id: number | null
  version_hash: string
  content: string
  applied_at: string | null
  applied_by: string | null
  is_active: boolean
  created_at: string
}

const preview = ref('')
const previewHash = ref('')
const changed = ref(false)
const loading = ref(false)
const applying = ref(false)
const error = ref('')
const success = ref('')
const versions = ref<ConfigVersion[]>([])

const applyDialogOpen = ref(false)
const rollbackDialogOpen = ref(false)
const rollbackLoading = ref(false)
const rollbackTargetId = ref<number | null>(null)

const versionModal = reactive({
  open: false,
  loading: false,
  error: '',
  tab: 'content' as 'content' | 'diff',
  data: null as ConfigVersionDetail | null,
})

async function loadPreview() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get('/config/preview') as { data: { content: string; version_hash: string; changed: boolean } }
    preview.value = res.data.content
    previewHash.value = res.data.version_hash
    changed.value = res.data.changed
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function applyConfig() {
  applying.value = true
  error.value = ''
  success.value = ''
  try {
    await api.post('/config/apply', {})
    success.value = '配置已应用并重载 Gateway'
    await loadVersions()
    await loadPreview()
  } catch (e: any) {
    error.value = e.message
  } finally {
    applying.value = false
    applyDialogOpen.value = false
  }
}

function askRollback(id: number) {
  rollbackTargetId.value = id
  rollbackDialogOpen.value = true
}

async function doRollback() {
  if (rollbackTargetId.value === null || rollbackLoading.value) return
  rollbackLoading.value = true
  error.value = ''
  success.value = ''
  try {
    await api.post(`/config/rollback/${rollbackTargetId.value}`, {})
    success.value = '已回滚到选中版本'
    await loadVersions()
    await loadPreview()
  } catch (e: any) {
    error.value = e.message
  } finally {
    rollbackLoading.value = false
    rollbackDialogOpen.value = false
    rollbackTargetId.value = null
  }
}

async function loadVersions() {
  try {
    const res = await api.get('/config/versions') as { data: ConfigVersion[] }
    versions.value = res.data
  } catch (e: any) {
    error.value = e.message
  }
}

async function openVersion(version: ConfigVersion) {
  versionModal.open = true
  versionModal.loading = true
  versionModal.error = ''
  versionModal.tab = 'content'
  versionModal.data = null
  loadPreview()
  try {
    const res = await getConfigVersion(version.id) as { data: ConfigVersionDetail }
    versionModal.data = res.data
  } catch (e: any) {
    versionModal.error = e.message
  } finally {
    versionModal.loading = false
  }
}

function closeVersion() {
  versionModal.open = false
  versionModal.data = null
  versionModal.error = ''
}

const versionDiff = computed<DiffLine[]>(() => {
  if (!versionModal.data) return []
  return diffLines(versionModal.data.content, preview.value)
})

const versionDiffChanged = computed(() => versionDiff.value.some((line) => line.type !== 'context'))

function diffLineClass(line: DiffLine) {
  switch (line.type) {
    case 'add': return 'bg-rx-success-muted text-rx-text'
    case 'del': return 'bg-rx-danger-muted text-rx-text'
    default: return 'text-rx-text-secondary'
  }
}

function diffLinePrefix(line: DiffLine) {
  if (line.type === 'add') return '+'
  if (line.type === 'del') return '-'
  return ' '
}

onMounted(() => {
  loadPreview()
  loadVersions()
})
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <PageHeading />
      <div class="flex items-center gap-2">
        <button class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated" @click="loadPreview">
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button class="flex items-center gap-2 px-3 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors" :disabled="applying" @click="applyDialogOpen = true">
          <Play class="w-4 h-4" />
          {{ applying ? '应用中...' : '应用配置' }}
        </button>
      </div>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>
    <div v-if="success" class="mb-4 p-4 rounded-lg bg-rx-success/10 text-rx-success border border-rx-success/20">
      {{ success }}
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="lg:col-span-2 bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
        <div class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm">
          <Eye class="w-4 h-4" />
          配置预览
          <span v-if="changed" class="ml-2 px-2 py-0.5 rounded bg-rx-warning/10 text-rx-warning text-xs">有变更</span>
        </div>
        <pre class="p-4 text-xs font-mono text-rx-text overflow-auto max-h-[600px] whitespace-pre-wrap">{{ preview || '加载中...' }}</pre>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
        <div class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm">
          <Clock class="w-4 h-4" />
          历史版本
        </div>
        <div class="divide-y divide-rx-border max-h-[600px] overflow-auto">
          <div
            v-for="version in versions"
            :key="version.id"
            class="px-4 py-3 hover:bg-rx-panel-elevated/50"
          >
            <div class="flex items-center justify-between">
              <span class="font-mono text-xs text-rx-muted">{{ version.version_hash.slice(0, 12) }}</span>
              <span v-if="version.is_active" class="px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs">生效中</span>
            </div>
            <div class="text-xs text-rx-muted mt-1">
              {{ version.created_at ? new Date(version.created_at).toLocaleString() : '-' }}
            </div>
            <div class="text-xs text-rx-muted mt-0.5">
              应用人：{{ version.applied_by || '—' }}
            </div>
            <div class="flex items-center gap-3 mt-2">
              <button
                class="flex items-center gap-1 text-xs text-rx-primary hover:text-rx-primary-hover"
                @click="openVersion(version)"
              >
                <Eye class="w-3 h-3" />
                查看
              </button>
              <button
                v-if="!version.is_active"
                class="flex items-center gap-1 text-xs text-rx-primary hover:text-rx-primary-hover"
                @click="askRollback(version.id)"
              >
                <RotateCcw class="w-3 h-3" />
                回滚到此版本
              </button>
            </div>
          </div>
          <div v-if="versions.length === 0" class="px-4 py-8 text-center text-rx-muted text-sm">
            暂无历史版本
          </div>
        </div>
      </div>
    </div>

    <div
      v-if="versionModal.open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeVersion"
    >
      <div class="w-full max-w-3xl bg-rx-panel border border-rx-border rounded-xl shadow-2xl flex flex-col max-h-[85vh]">
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">版本详情</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeVersion"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="px-5 py-4 space-y-4 overflow-auto">
          <div
            v-if="versionModal.error"
            class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
          >
            {{ versionModal.error }}
          </div>
          <div v-else-if="versionModal.loading" class="text-sm text-rx-muted">加载中...</div>
          <template v-else-if="versionModal.data">
            <div class="space-y-3">
              <div>
                <span class="block text-xs text-rx-muted mb-1">版本哈希</span>
                <code class="text-xs font-mono break-all text-rx-text">{{ versionModal.data.version_hash }}</code>
              </div>
              <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <span class="block text-xs text-rx-muted mb-1">创建时间</span>
                  <span class="text-sm text-rx-text">{{ new Date(versionModal.data.created_at).toLocaleString() }}</span>
                </div>
                <div>
                  <span class="block text-xs text-rx-muted mb-1">应用人</span>
                  <span class="text-sm text-rx-text">{{ versionModal.data.applied_by || '—' }}</span>
                </div>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <button
                class="px-3 py-1.5 rounded-lg text-xs transition-colors"
                :class="versionModal.tab === 'content' ? 'bg-rx-primary-muted text-rx-primary' : 'border border-rx-border text-rx-muted hover:bg-rx-panel-elevated'"
                @click="versionModal.tab = 'content'"
              >
                配置全文
              </button>
              <button
                class="px-3 py-1.5 rounded-lg text-xs transition-colors"
                :class="versionModal.tab === 'diff' ? 'bg-rx-primary-muted text-rx-primary' : 'border border-rx-border text-rx-muted hover:bg-rx-panel-elevated'"
                @click="versionModal.tab = 'diff'"
              >
                与当前预览对比
              </button>
              <span
                v-if="versionModal.data.is_active"
                class="ml-auto px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs"
              >生效中</span>
            </div>

            <pre
              v-if="versionModal.tab === 'content'"
              class="p-3 text-xs font-mono text-rx-text bg-rx-bg border border-rx-border rounded-lg overflow-auto max-h-[50vh] whitespace-pre-wrap"
            >{{ versionModal.data.content }}</pre>

            <div
              v-else-if="!versionDiffChanged"
              class="p-3 text-xs text-rx-muted bg-rx-bg border border-rx-border rounded-lg"
            >
              该版本与当前预览无差异
            </div>

            <div
              v-else
              class="p-2 bg-rx-bg border border-rx-border rounded-lg overflow-auto max-h-[50vh]"
            >
              <div
                v-for="(line, index) in versionDiff"
                :key="index"
                class="px-2 py-0.5 text-xs font-mono whitespace-pre-wrap break-all"
                :class="diffLineClass(line)"
              >
                <span class="select-none text-rx-text-tertiary">{{ diffLinePrefix(line) }}</span>{{ line.text }}
              </div>
            </div>
          </template>
        </div>

        <div class="flex justify-end px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeVersion"
          >
            关闭
          </button>
        </div>
      </div>
    </div>

    <ConfirmDialog
      v-model="applyDialogOpen"
      title="应用配置"
      message="确定要应用当前配置到 Gateway 吗？"
      confirm-text="应用"
      :loading="applying"
      @confirm="applyConfig"
    />

    <ConfirmDialog
      v-model="rollbackDialogOpen"
      title="版本回滚"
      message="确定要回滚到该版本吗？"
      confirm-text="回滚"
      :loading="rollbackLoading"
      @confirm="doRollback"
    />
  </div>
</template>
