<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Play, Square, RotateCcw, Hammer, Activity, Clock } from 'lucide-vue-next'
import api from '../api'

interface Project {
  id: number
  name: string
  display_name: string
  domain: string
  status: string
  compose_file_path: string
}

interface LifecycleEvent {
  id: number
  action: string
  status: string
  output: string | null
  triggered_by: string | null
  created_at: string
}

const route = useRoute()
const projects = ref<Project[]>([])
const selectedId = ref<number | null>(null)
const events = ref<LifecycleEvent[]>([])
const loading = ref(false)
const acting = ref(false)
const error = ref('')
const success = ref('')
let pollTimer: ReturnType<typeof setInterval> | null = null

function startPolling() {
  stopPolling()
  pollTimer = setInterval(() => {
    if (selectedId.value) loadEvents()
  }, 3000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

const selectedProject = computed(() => {
  return projects.value.find(p => p.id === selectedId.value) || null
})

async function loadProjects() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get('/projects') as { data: Project[] }
    projects.value = res.data

    const queryProject = route.query.project
    if (queryProject) {
      const id = Number(queryProject)
      const found = projects.value.find(p => p.id === id)
      if (found) selectedId.value = id
    }
    if (!selectedId.value && projects.value.length > 0) {
      selectedId.value = projects.value[0].id
    }
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

async function loadEvents() {
  if (!selectedId.value) return
  try {
    const res = await api.get(`/lifecycle/${selectedId.value}/events`) as { data: LifecycleEvent[] }
    events.value = res.data
  } catch (e: any) {
    error.value = e.message
  }
}

async function doAction(action: 'start' | 'stop' | 'restart' | 'build') {
  if (!selectedId.value) return
  const labels: Record<string, string> = { start: '启动', stop: '停止', restart: '重启', build: '构建' }
  if (!confirm(`确定要${labels[action]}该项目吗？`)) return

  acting.value = true
  error.value = ''
  success.value = ''
  try {
    await api.post(`/lifecycle/${selectedId.value}/${action}`, {})
    success.value = `已触发${labels[action]}操作`
    loadEvents()
  } catch (e: any) {
    error.value = e.message
  } finally {
    acting.value = false
  }
}

function statusClass(status: string) {
  switch (status) {
    case 'online': return 'text-rx-success bg-rx-success/10 border-rx-success/20'
    case 'offline': return 'text-rx-warning bg-rx-warning/10 border-rx-warning/20'
    case 'deprecated': return 'text-rx-muted bg-rx-muted/10 border-rx-muted/20'
    default: return 'text-rx-primary bg-rx-primary/10 border-rx-primary/20'
  }
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    draft: '草稿',
    registered: '已注册',
    online: '在线',
    offline: '离线',
    deprecated: '已废弃',
  }
  return map[status] || status
}

function eventStatusClass(status: string) {
  switch (status) {
    case 'success': return 'text-rx-success'
    case 'failed': return 'text-rx-danger'
    default: return 'text-rx-warning'
  }
}

watch(selectedId, () => {
  loadEvents()
  startPolling()
})

onMounted(() => {
  loadProjects().then(() => {
    loadEvents()
    startPolling()
  })
})

onUnmounted(stopPolling)
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <h2 class="text-2xl font-semibold">生命周期</h2>
      <div class="flex items-center gap-2">
        <select
          v-model="selectedId"
          class="px-3 py-2 bg-rx-bg border border-rx-border rounded-lg text-sm focus:outline-none focus:border-rx-primary"
        >
          <option v-for="p in projects" :key="p.id" :value="p.id">
            {{ p.display_name }} ({{ p.name }})
          </option>
        </select>
      </div>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>
    <div v-if="success" class="mb-4 p-4 rounded-lg bg-rx-success/10 text-rx-success border border-rx-success/20">
      {{ success }}
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div class="lg:col-span-1 bg-rx-panel border border-rx-border rounded-xl p-5">
        <h3 class="text-lg font-medium mb-4 flex items-center gap-2">
          <Activity class="w-5 h-5 text-rx-primary" />
          当前项目
        </h3>
        <div v-if="selectedProject" class="space-y-3">
          <div>
            <p class="text-xs text-rx-muted">显示名称</p>
            <p class="font-medium">{{ selectedProject.display_name }}</p>
          </div>
          <div>
            <p class="text-xs text-rx-muted">标识</p>
            <p class="font-mono text-sm">{{ selectedProject.name }}</p>
          </div>
          <div>
            <p class="text-xs text-rx-muted">域名</p>
            <p class="font-mono text-sm">{{ selectedProject.domain }}</p>
          </div>
          <div>
            <p class="text-xs text-rx-muted">状态</p>
            <span class="inline-block px-2 py-0.5 rounded border text-xs mt-1" :class="statusClass(selectedProject.status)">
              {{ statusLabel(selectedProject.status) }}
            </span>
          </div>
          <div class="pt-3 flex flex-wrap gap-2">
            <button
              class="flex items-center gap-2 px-3 py-2 bg-rx-success/10 text-rx-success hover:bg-rx-success/20 rounded-lg transition-colors disabled:opacity-50"
              :disabled="acting"
              @click="doAction('start')"
            >
              <Play class="w-4 h-4" />
              启动
            </button>
            <button
              class="flex items-center gap-2 px-3 py-2 bg-rx-warning/10 text-rx-warning hover:bg-rx-warning/20 rounded-lg transition-colors disabled:opacity-50"
              :disabled="acting"
              @click="doAction('stop')"
            >
              <Square class="w-4 h-4" />
              停止
            </button>
            <button
              class="flex items-center gap-2 px-3 py-2 bg-rx-primary/10 text-rx-primary hover:bg-rx-primary/20 rounded-lg transition-colors disabled:opacity-50"
              :disabled="acting"
              @click="doAction('restart')"
            >
              <RotateCcw class="w-4 h-4" />
              重启
            </button>
            <button
              class="flex items-center gap-2 px-3 py-2 bg-rx-primary/10 text-rx-primary hover:bg-rx-primary/20 rounded-lg transition-colors disabled:opacity-50"
              :disabled="acting"
              @click="doAction('build')"
            >
              <Hammer class="w-4 h-4" />
              构建
            </button>
          </div>
        </div>
        <div v-else class="text-rx-muted text-sm">
          暂无项目
        </div>
      </div>

      <div class="lg:col-span-2 bg-rx-panel border border-rx-border rounded-xl overflow-hidden">
        <div class="px-4 py-3 border-b border-rx-border flex items-center gap-2 text-rx-muted text-sm">
          <Clock class="w-4 h-4" />
          操作事件
        </div>
        <div class="divide-y divide-rx-border max-h-[600px] overflow-auto">
          <div v-for="event in events" :key="event.id" class="px-4 py-3 hover:bg-white/[0.02]">
            <div class="flex items-center justify-between">
              <span class="font-mono text-xs text-rx-muted uppercase">{{ event.action }}</span>
              <span class="text-xs" :class="eventStatusClass(event.status)">{{ event.status }}</span>
            </div>
            <p v-if="event.output" class="text-xs text-rx-muted mt-1 font-mono whitespace-pre-wrap">{{ event.output }}</p>
            <p class="text-xs text-rx-muted mt-1">
              {{ event.created_at ? new Date(event.created_at).toLocaleString() : '-' }}
              <span v-if="event.triggered_by">· {{ event.triggered_by }}</span>
            </p>
          </div>
          <div v-if="events.length === 0" class="px-4 py-8 text-center text-rx-muted text-sm">
            暂无生命周期事件
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
