<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RefreshCw, Play, RotateCcw, Eye, Clock } from 'lucide-vue-next'
import api from '../api'

interface ConfigVersion {
  id: number
  version_hash: string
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
  if (!confirm('确定要应用当前配置到 Gateway 吗？')) return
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
  }
}

async function rollback(id: number) {
  if (!confirm('确定要回滚到该版本吗？')) return
  error.value = ''
  success.value = ''
  try {
    await api.post(`/config/rollback/${id}`, {})
    success.value = '已回滚到选中版本'
    loadVersions()
    loadPreview()
  } catch (e: any) {
    error.value = e.message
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

onMounted(() => {
  loadPreview()
  loadVersions()
})
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-2xl font-semibold">配置中心</h2>
      <div class="flex items-center gap-2">
        <button class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-white/5" @click="loadPreview">
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button class="flex items-center gap-2 px-3 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors" :disabled="applying" @click="applyConfig">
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
      <div class="lg:col-span-2 bg-rx-panel border border-rx-border rounded-xl overflow-hidden">
        <div class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm">
          <Eye class="w-4 h-4" />
          配置预览
          <span v-if="changed" class="ml-2 px-2 py-0.5 rounded bg-rx-warning/10 text-rx-warning text-xs">有变更</span>
        </div>
        <pre class="p-4 text-xs font-mono text-rx-text overflow-auto max-h-[600px] whitespace-pre-wrap">{{ preview || '加载中...' }}</pre>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl overflow-hidden">
        <div class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm">
          <Clock class="w-4 h-4" />
          历史版本
        </div>
        <div class="divide-y divide-rx-border max-h-[600px] overflow-auto">
          <div
            v-for="version in versions"
            :key="version.id"
            class="px-4 py-3 hover:bg-white/[0.02]"
          >
            <div class="flex items-center justify-between">
              <span class="font-mono text-xs text-rx-muted">{{ version.version_hash.slice(0, 12) }}</span>
              <span v-if="version.is_active" class="px-2 py-0.5 rounded bg-rx-success/10 text-rx-success text-xs">生效中</span>
            </div>
            <div class="text-xs text-rx-muted mt-1">
              {{ version.created_at ? new Date(version.created_at).toLocaleString() : '-' }}
            </div>
            <button
              v-if="!version.is_active"
              class="mt-2 flex items-center gap-1 text-xs text-rx-primary hover:text-rx-primary-hover"
              @click="rollback(version.id)"
            >
              <RotateCcw class="w-3 h-3" />
              回滚到此版本
            </button>
          </div>
          <div v-if="versions.length === 0" class="px-4 py-8 text-center text-rx-muted text-sm">
            暂无历史版本
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
