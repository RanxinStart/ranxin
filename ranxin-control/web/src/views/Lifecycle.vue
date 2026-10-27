<script setup lang="ts">
import PageHeading from '../components/PageHeading.vue'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  Layers,
  Server,
  Play,
  Square,
  RotateCcw,
  Hammer,
  ChevronDown,
  CheckCircle2,
  XCircle,
  Loader,
  Clock,
} from 'lucide-vue-next'
import api from '../api'
import ConfirmDialog from '../components/ConfirmDialog.vue'

/** 项目信息 */
interface Project {
  id: number
  name: string
  display_name: string
  domain: string
  status: string
  compose_file_path: string
}

/** 生命周期事件 */
interface LifecycleEvent {
  id: number
  action: string
  status: string
  output: string | null
  triggered_by: string | null
  created_at: string
  updated_at: string
}

const route = useRoute()
const projects = ref<Project[]>([])
const selectedId = ref<number | null>(null)
const events = ref<LifecycleEvent[]>([])
const loading = ref(false)
const acting = ref(false)
const error = ref('')
const success = ref('')
const selectedEventId = ref<number | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null

const actionLabels: Record<'start' | 'stop' | 'restart' | 'build', string> = {
  start: '启动',
  stop: '停止',
  restart: '重启',
  build: '构建',
}

const actionDialogOpen = ref(false)
const pendingAction = ref<'start' | 'stop' | 'restart' | 'build' | null>(null)

const actionMessage = computed(() =>
  pendingAction.value ? `确定要${actionLabels[pendingAction.value]}该项目吗？` : '',
)

const actionConfirmText = computed(() =>
  pendingAction.value ? actionLabels[pendingAction.value] : '确认',
)

/** 启动轮询 */
function startPolling() {
  stopPolling()
  pollTimer = setInterval(() => {
    if (selectedId.value) {
      loadEvents()
      loadProjects(true)
    }
  }, 3000)
}

/** 停止轮询 */
function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

/** 当前选中的项目 */
const selectedProject = computed(() => {
  return projects.value.find((p) => p.id === selectedId.value) || null
})

/** 加载项目列表 */
async function loadProjects(silent = false) {
  loading.value = true
  if (!silent) error.value = ''
  try {
    const res = (await api.get('/projects')) as { data: Project[] }
    projects.value = res.data
  } catch (e: any) {
    if (!silent) error.value = e.message
  } finally {
    loading.value = false
  }
}

function applyInitialSelection() {
  const queryProject = route.query.project
  if (queryProject) {
    const id = Number(queryProject)
    const found = projects.value.find((p) => p.id === id)
    if (found) {
      selectedId.value = id
      return
    }
  }
  if (!selectedId.value && projects.value.length > 0) {
    selectedId.value = projects.value[0].id
  }
}

/** 加载生命周期事件 */
async function loadEvents() {
  if (!selectedId.value) return
  try {
    const res = (await api.get(`/lifecycle/${selectedId.value}/events`)) as { data: LifecycleEvent[] }
    events.value = res.data
    // 首次加载默认展开最新一条事件
    if (selectedEventId.value === null && events.value.length > 0) {
      selectedEventId.value = events.value[0].id
    }
  } catch (e: any) {
    error.value = e.message
  }
}

function askAction(action: 'start' | 'stop' | 'restart' | 'build') {
  pendingAction.value = action
  actionDialogOpen.value = true
}

async function runAction() {
  const action = pendingAction.value
  if (!action || !selectedId.value || acting.value) return

  acting.value = true
  error.value = ''
  success.value = ''
  try {
    await api.post(`/lifecycle/${selectedId.value}/${action}`, {})
    success.value = `已触发${actionLabels[action]}操作`
    loadEvents()
    loadProjects(true)
  } catch (e: any) {
    error.value = e.message
  } finally {
    acting.value = false
    actionDialogOpen.value = false
    pendingAction.value = null
  }
}

/** 项目状态样式 */
function statusClass(status: string) {
  switch (status) {
    case 'online':
      return 'text-rx-success bg-rx-success-muted border-rx-success/30'
    case 'offline':
      return 'text-rx-warning bg-rx-warning-muted border-rx-warning/30'
    case 'deprecated':
      return 'text-rx-text-tertiary bg-rx-panel-elevated border-rx-border'
    default:
      return 'text-rx-primary bg-rx-primary-muted border-rx-primary/30'
  }
}

/** 项目状态显示文本 */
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

/** 事件动作显示文本 */
function actionLabel(action: string) {
  const map: Record<string, string> = {
    start: 'START',
    stop: 'STOP',
    restart: 'RESTART',
    build: 'BUILD',
    health_check: 'HEALTH',
  }
  return map[action] || action.toUpperCase()
}

/** 事件状态样式 */
function eventStatusStyle(status: string) {
  switch (status) {
    case 'success':
      return { text: 'text-rx-success', bg: 'bg-rx-success-muted', border: 'border-rx-success/30' }
    case 'failed':
      return { text: 'text-rx-danger', bg: 'bg-rx-danger-muted', border: 'border-rx-danger/30' }
    default:
      return { text: 'text-rx-warning', bg: 'bg-rx-warning-muted', border: 'border-rx-warning/30' }
  }
}

/** 事件状态显示文本 */
function eventStatusLabel(status: string) {
  const map: Record<string, string> = { success: '成功', failed: '失败', pending: '执行中' }
  return map[status] || status
}

/** 格式化时间 */
function formatTime(iso: string | null) {
  if (!iso) return '-'
  const d = new Date(iso)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`
}

/** 计算用时 */
function formatDuration(event: LifecycleEvent) {
  if (event.status === 'pending') return null
  const start = new Date(event.created_at).getTime()
  const end = new Date(event.updated_at).getTime()
  const ms = end - start
  if (ms < 0 || isNaN(ms)) return null
  if (ms < 1000) return `${ms}ms`
  const s = Math.floor(ms / 1000)
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rs = s % 60
  if (m < 60) return `${m}m${rs}s`
  const h = Math.floor(m / 60)
  const rm = m % 60
  return `${h}h${rm}m`
}

/** 判断事件是否展开 */
function isEventOpen(id: number) {
  return selectedEventId.value === id
}

/** 切换事件展开状态（互斥：同时只展开一个） */
function toggleEvent(id: number) {
  selectedEventId.value = selectedEventId.value === id ? null : id
}

watch(selectedId, () => {
  selectedEventId.value = null
  loadEvents()
  startPolling()
})

onMounted(() => {
  loadProjects().then(() => {
    applyInitialSelection()
    loadEvents()
    startPolling()
  })
})

onUnmounted(stopPolling)
</script>

<template>
  <div>
    <PageHeading />
    <!-- 全局提示 -->
    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger-muted text-rx-danger border border-rx-danger/30">
      {{ error }}
    </div>
    <div v-if="success" class="mb-4 p-4 rounded-lg bg-rx-success-muted text-rx-success border border-rx-success/30">
      {{ success }}
    </div>

    <div class="flex flex-col lg:flex-row gap-6">
      <!-- 左侧面板 -->
      <section class="lg:w-96 shrink-0 flex flex-col gap-4">
        <!-- 项目选择器 -->
        <div class="rounded-lg overflow-hidden border border-rx-border bg-rx-panel">
          <div class="flex items-center justify-between px-4 py-2.5 border-b border-rx-border">
            <div class="flex items-center gap-2">
              <Layers class="w-4 h-4 text-rx-text-tertiary" />
              <span class="text-xs font-semibold text-rx-text-secondary">选择项目</span>
            </div>
            <span class="text-xs text-rx-text-tertiary">{{ projects.length }} 个项目</span>
          </div>
          <div class="flex flex-col gap-0.5 p-2">
            <button
              v-for="p in projects"
              :key="p.id"
              class="flex items-center gap-2.5 px-3 py-2 text-xs rounded-md truncate transition-colors duration-150 text-left"
              :class="
                selectedId === p.id
                  ? 'text-rx-primary bg-rx-primary-muted'
                  : 'text-rx-text-secondary hover:bg-rx-panel-elevated hover:text-rx-text'
              "
              @click="selectedId = p.id"
            >
              <span
                class="w-1.5 h-1.5 shrink-0 rounded-full"
                :class="selectedId === p.id ? 'bg-rx-primary' : 'bg-rx-text-tertiary'"
              />
              <span class="truncate">
                {{ p.display_name }}
                <span :class="selectedId === p.id ? 'text-rx-primary' : 'text-rx-text-tertiary'">
                  ({{ p.name }})
                </span>
              </span>
            </button>
            <div v-if="projects.length === 0 && !loading" class="px-3 py-2 text-xs text-rx-text-tertiary">
              暂无项目
            </div>
          </div>
        </div>

        <!-- 当前项目 -->
        <h2 class="text-sm font-semibold text-rx-text-secondary">当前项目</h2>

        <!-- 项目信息卡 -->
        <div v-if="selectedProject" class="rounded-lg overflow-hidden border border-rx-border bg-rx-panel">
          <!-- 卡片头部 -->
          <div class="px-4 py-3 border-b border-rx-border flex items-center justify-between">
            <div class="flex items-center gap-3 min-w-0 flex-1">
              <div class="w-8 h-8 flex items-center justify-center shrink-0 rounded-md bg-rx-primary-muted">
                <Server class="w-4 h-4 text-rx-primary" />
              </div>
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold truncate text-rx-text">{{ selectedProject.display_name }}</div>
                <div class="text-xs truncate text-rx-text-tertiary">{{ selectedProject.name }}</div>
              </div>
            </div>
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 rounded-full border"
              :class="statusClass(selectedProject.status)"
            >
              <span class="w-1.5 h-1.5 rounded-full" :class="selectedProject.status === 'online' ? 'bg-rx-success' : selectedProject.status === 'offline' ? 'bg-rx-warning' : 'bg-rx-text-tertiary'" />
              {{ statusLabel(selectedProject.status) }}
            </span>
          </div>

          <!-- 卡片主体 -->
          <div class="px-4 py-3 flex flex-col gap-2.5">
            <div class="flex items-center justify-between">
              <span class="text-xs text-rx-text-tertiary">标识</span>
              <span class="text-xs font-mono text-rx-text-secondary">{{ selectedProject.name }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-xs text-rx-text-tertiary">域名</span>
              <span class="text-xs font-mono text-rx-primary">{{ selectedProject.domain }}</span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-xs text-rx-text-tertiary">状态</span>
              <span
                class="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium whitespace-nowrap rounded-sm border"
                :class="statusClass(selectedProject.status)"
              >
                <span class="w-1.5 h-1.5 rounded-full" :class="selectedProject.status === 'online' ? 'bg-rx-success' : selectedProject.status === 'offline' ? 'bg-rx-warning' : 'bg-rx-text-tertiary'" />
                {{ statusLabel(selectedProject.status) }}
              </span>
            </div>
            <div class="flex items-center justify-between">
              <span class="text-xs text-rx-text-tertiary">编排文件</span>
              <span class="text-xs text-rx-text-secondary truncate max-w-[180px]">{{ selectedProject.compose_file_path }}</span>
            </div>
          </div>

          <!-- 卡片操作 -->
          <div class="px-4 py-3 flex items-center gap-2 flex-wrap border-t border-rx-border">
            <button
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-success text-rx-success transition-colors duration-150 hover:bg-rx-success-muted disabled:opacity-50"
              :disabled="acting"
              @click="askAction('start')"
            >
              <Play class="w-3 h-3" />
              启动
            </button>
            <button
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-danger text-rx-danger transition-colors duration-150 hover:bg-rx-danger-muted disabled:opacity-50"
              :disabled="acting"
              @click="askAction('stop')"
            >
              <Square class="w-3 h-3" />
              停止
            </button>
            <button
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-primary text-rx-primary transition-colors duration-150 hover:bg-rx-primary-muted disabled:opacity-50"
              :disabled="acting"
              @click="askAction('restart')"
            >
              <RotateCcw class="w-3 h-3" />
              重启
            </button>
            <button
              class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium whitespace-nowrap rounded-md border border-rx-primary text-rx-primary transition-colors duration-150 hover:bg-rx-primary-muted disabled:opacity-50"
              :disabled="acting"
              @click="askAction('build')"
            >
              <Hammer class="w-3 h-3" />
              构建
            </button>
          </div>
        </div>

        <div v-else class="rounded-lg border border-rx-border bg-rx-panel p-4 text-rx-text-secondary text-sm">
          暂无项目
        </div>
      </section>

      <!-- 右侧面板：操作事件 -->
      <section class="flex-1 min-w-0 flex flex-col gap-4">
        <div class="flex items-center justify-between">
          <h2 class="text-sm font-semibold text-rx-text-secondary">操作事件</h2>
          <span class="text-xs text-rx-text-tertiary">最近 {{ events.length }} 条记录</span>
        </div>

        <div class="flex flex-col gap-2">
          <details
            v-for="event in events"
            :key="event.id"
            :open="isEventOpen(event.id)"
            class="group rounded-lg border border-rx-border bg-rx-panel overflow-hidden"
          >
            <summary
              class="flex items-center justify-between px-4 py-3 cursor-pointer select-none list-none"
              @click.prevent="toggleEvent(event.id)"
            >
              <div class="flex items-center gap-3 min-w-0 flex-1">
                <span class="inline-flex items-center px-2 py-0.5 text-xs font-semibold whitespace-nowrap rounded-sm bg-rx-primary-muted text-rx-primary">
                  {{ actionLabel(event.action) }}
                </span>
                <span
                  class="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium whitespace-nowrap rounded-sm border"
                  :class="[
                    eventStatusStyle(event.status).text,
                    eventStatusStyle(event.status).bg,
                    eventStatusStyle(event.status).border,
                  ]"
                >
                  <CheckCircle2 v-if="event.status === 'success'" class="w-3 h-3" />
                  <XCircle v-else-if="event.status === 'failed'" class="w-3 h-3" />
                  <Loader v-else class="w-3 h-3 animate-spin" />
                  {{ eventStatusLabel(event.status) }}
                </span>
              </div>
              <div class="flex items-center gap-3 shrink-0">
                <span v-if="formatDuration(event)" class="inline-flex items-center gap-1 text-xs whitespace-nowrap text-rx-text-tertiary">
                  <Clock class="w-3 h-3" />
                  用时 {{ formatDuration(event) }}
                </span>
                <span class="text-xs whitespace-nowrap text-rx-text-tertiary">{{ formatTime(event.created_at) }}</span>
                <ChevronDown
                  class="w-4 h-4 transition-transform duration-200 text-rx-text-tertiary"
                  :class="{ 'rotate-180': isEventOpen(event.id) }"
                />
              </div>
            </summary>
            <div class="px-4 pb-4">
              <div
                v-if="event.output"
                class="p-3 text-xs leading-relaxed overflow-auto whitespace-pre font-mono rounded-md border bg-rx-bg border-rx-border text-rx-text-secondary max-h-64"
              >
                {{ event.output }}
              </div>
              <div v-else class="p-3 text-xs text-rx-text-tertiary rounded-md border bg-rx-bg border-rx-border max-h-64">
                暂无输出日志
              </div>
              <p v-if="event.triggered_by" class="mt-2 text-xs text-rx-text-tertiary">
                触发者：{{ event.triggered_by }}
              </p>
            </div>
          </details>

          <div
            v-if="events.length === 0"
            class="flex flex-col items-center justify-center gap-2 rounded-lg border border-rx-border bg-rx-panel py-10 text-rx-text-secondary"
          >
            <Clock class="w-8 h-8 text-rx-text-tertiary" />
            <span class="text-sm">暂无生命周期事件</span>
          </div>
        </div>
      </section>
    </div>

    <ConfirmDialog
      v-model="actionDialogOpen"
      title="生命周期操作"
      :message="actionMessage"
      :confirm-text="actionConfirmText"
      :loading="acting"
      @confirm="runAction"
    />
  </div>
</template>

<style scoped>
/* 移除 details/summary 默认三角标记 */
summary::-webkit-details-marker {
  display: none;
}
summary::marker {
  display: none;
  content: '';
}
</style>
