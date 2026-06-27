<template>
  <div class="p-6 animate-fadeInUp">
    <!-- 页头 -->
    <div class="flex items-start justify-between mb-5">
      <div>
        <h2
          class="text-xl cyber-heading-prefix"
          :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
        >导出中心</h2>
        <p class="text-xs mt-2" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
          // 异步导出任务列表。大数据量导出走后台流式处理。
        </p>
      </div>
      <div class="flex gap-2">
        <button @click="loadJobs" class="cyber-btn cyber-btn-ghost">↻ 刷新</button>
        <button v-if="assets.length > 0" @click="openCreateDialog" class="cyber-btn cyber-btn-primary">
          + 创建导出
        </button>
      </div>
    </div>

    <!-- 任务列表 -->
    <div class="cyber-card cyber-corners overflow-hidden">
      <div
        v-if="loading"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING JOBS...
      </div>
      <div
        v-else-if="jobs.length === 0"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <div :style="{ color: 'var(--accent-magenta)', fontSize: '28px' }">∅</div>
        <p class="mt-2">// 暂无导出任务，点击「创建导出」开始</p>
      </div>
      <table v-else class="cyber-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>任务名</th>
            <th>目标</th>
            <th>类型</th>
            <th class="w-48">状态</th>
            <th>大小</th>
            <th>创建时间</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="job in jobs" :key="job.id">
            <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ job.id }}</td>
            <td :style="{ color: 'var(--text-primary)', fontWeight: 600 }">{{ job.task_name }}</td>
            <td class="text-xs" :style="{ fontFamily: 'var(--font-code)' }">
              <div :style="{ color: 'var(--accent-cyan)' }">{{ job.target_project }}</div>
              <div :style="{ color: 'var(--text-muted)' }">{{ job.target_db }}</div>
            </td>
            <td>
              <span class="cyber-tag cyber-tag-cyan">{{ job.export_kind }}</span>
            </td>
            <td>
              <StatusBadge :status="job.status" />
            </td>
            <td class="text-xs text-right" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
              {{ job.file_size ? formatSize(job.file_size) : '-' }}
            </td>
            <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ formatTime(job.created_at) }}</td>
            <td>
              <button
                v-if="job.status === 'success' && job.file_path"
                @click="download(job)"
                class="text-xs hover:underline"
                :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-code)' }"
              >↓ 下载</button>
              <span
                v-else-if="job.status === 'failed'"
                class="text-xs"
                :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }"
                :title="job.error_log || ''"
              >⚠ 查看错误</span>
              <span v-else class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">... 等待中</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 创建导出弹窗 -->
    <div v-if="showCreate" class="cyber-overlay" @click.self="closeCreateDialog">
      <div class="cyber-modal animate-fadeInUp">
        <!-- 弹窗头 -->
        <div
          class="px-5 py-4 flex items-center justify-between"
          :style="{ borderBottom: '1px solid var(--border-accent)', background: 'var(--bg-elevated)' }"
        >
          <div>
            <h3
              class="text-base cyber-heading-prefix"
              :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
            >创建导出任务</h3>
            <p class="text-[11px] mt-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
              整库备份会把所有表的结构 + 数据导出为一个 .sql 文件，方便整体恢复。
            </p>
          </div>
          <button @click="closeCreateDialog" class="text-xl leading-none" :style="{ color: 'var(--text-muted)' }">×</button>
        </div>

        <!-- 表单 -->
        <div class="px-5 py-4 overflow-y-auto flex-1 space-y-4">
          <div>
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">任务名</label>
            <input v-model="form.taskName" type="text" placeholder="例如：tools库备份_20260627" class="cyber-input" />
          </div>

          <div>
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">目标资产</label>
            <select v-model="form.assetId" @change="onAssetChange" class="cyber-input">
              <option :value="0" disabled>请选择资产</option>
              <option v-for="a in assets" :key="a.id" :value="a.id">
                {{ a.project_name }} / {{ a.db_schema }}
              </option>
            </select>
          </div>

          <div>
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">数据源</label>
            <div class="flex gap-4">
              <label class="flex items-center gap-1.5 text-sm" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-secondary)' }">
                <input type="radio" value="database" v-model="form.sourceType" :style="{ accentColor: 'var(--accent-cyan)' }" />
                <span>整库备份 (SQL)</span>
              </label>
              <label class="flex items-center gap-1.5 text-sm" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-secondary)' }">
                <input type="radio" value="table" v-model="form.sourceType" :style="{ accentColor: 'var(--accent-cyan)' }" />
                <span>单张表</span>
              </label>
            </div>
          </div>

          <div v-if="form.sourceType === 'table'">
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">表名</label>
            <select v-model="form.tableName" class="cyber-input" :disabled="loadingTables">
              <option value="" disabled>{{ loadingTables ? '加载中...' : '请选择表' }}</option>
              <option v-for="t in tables" :key="t" :value="t">{{ t }}</option>
            </select>
          </div>

          <div v-if="form.sourceType === 'table'">
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">导出格式</label>
            <div class="flex gap-4">
              <label
                v-for="k in ['sql', 'csv']"
                :key="k"
                class="flex items-center gap-1.5 text-sm"
                :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-secondary)' }"
              >
                <input type="radio" :value="k" v-model="form.exportKind" :style="{ accentColor: 'var(--accent-cyan)' }" />
                <span class="uppercase">{{ k }}</span>
              </label>
            </div>
          </div>

          <div
            v-if="formError"
            class="text-xs px-3 py-2 rounded"
            :style="{
              color: 'var(--accent-magenta)',
              background: 'rgba(255, 45, 123, 0.08)',
              border: '1px solid rgba(255, 45, 123, 0.4)',
              fontFamily: 'var(--font-code)',
            }"
          >⚠ {{ formError }}</div>
        </div>

        <!-- 弹窗底 -->
        <div
          class="px-5 py-3 flex justify-end gap-2"
          :style="{ borderTop: '1px solid var(--border-accent)', background: 'var(--bg-elevated)' }"
        >
          <button @click="closeCreateDialog" class="cyber-btn cyber-btn-ghost">取消</button>
          <button @click="submitCreate" :disabled="submitting" class="cyber-btn cyber-btn-primary">
            {{ submitting ? '提交中...' : '创建任务' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { assetApi, exportApi } from '@/api'
import StatusBadge from '../components/StatusBadge.vue'

interface ExportJob {
  id: number
  task_name: string
  operator: string
  target_project: string
  target_db: string
  export_kind: string
  status: 'running' | 'success' | 'failed'
  file_path: string | null
  file_size: number
  error_log: string | null
  created_at: string
  completed_at: string | null
}

const jobs = ref<ExportJob[]>([])
const assets = ref<any[]>([])
const tables = ref<string[]>([])
const loading = ref(false)
const loadingTables = ref(false)

const showCreate = ref(false)
const submitting = ref(false)
const formError = ref('')

const form = ref({
  taskName: '',
  assetId: 0,
  exportKind: 'sql',
  sourceType: 'database' as 'database' | 'table',
  tableName: '',
})

let pollTimer: ReturnType<typeof setInterval> | null = null

async function loadJobs() {
  loading.value = true
  try {
    const res = await exportApi.list()
    jobs.value = res.data
  } catch (e) {
    console.error('load jobs failed', e)
  } finally {
    loading.value = false
  }
}

async function loadAssets() {
  try {
    const res = await assetApi.list()
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  }
}

async function onAssetChange() {
  tables.value = []
  form.value.tableName = ''
  if (!form.value.assetId) return
  loadingTables.value = true
  try {
    const res = await assetApi.tables(form.value.assetId)
    tables.value = (res.data || []).map((t: any) => t.table_name || t.name)
  } catch (e) {
    console.error('load tables failed', e)
  } finally {
    loadingTables.value = false
  }
}

function openCreateDialog() {
  form.value = {
    taskName: '',
    assetId: 0,
    exportKind: 'sql',
    sourceType: 'database',
    tableName: '',
  }
  formError.value = ''
  showCreate.value = true
}

function closeCreateDialog() {
  showCreate.value = false
}

function validate(): string {
  if (!form.value.taskName.trim()) return '请填写任务名'
  if (!form.value.assetId) return '请选择目标资产'
  if (form.value.sourceType === 'table' && !form.value.tableName) {
    return '请选择表'
  }
  return ''
}

async function submitCreate() {
  const err = validate()
  if (err) {
    formError.value = err
    return
  }
  submitting.value = true
  formError.value = ''
  try {
    const source =
      form.value.sourceType === 'database'
        ? { type: 'database' }
        : { type: 'table', name: form.value.tableName }
    // 整库备份固定 SQL 格式
    const exportKind = form.value.sourceType === 'database' ? 'sql' : form.value.exportKind
    const payload: any = {
      task_name: form.value.taskName.trim(),
      asset_id: form.value.assetId,
      export_kind: exportKind,
      source,
    }
    await exportApi.create(payload)
    closeCreateDialog()
    await loadJobs()
    startPolling()
  } catch (e: any) {
    formError.value = e?.response?.data?.detail || e?.message || '创建失败'
  } finally {
    submitting.value = false
  }
}

async function download(job: ExportJob) {
  try {
    const res = await exportApi.download(job.id)
    const blob = new Blob([res.data])
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const filename = job.file_path?.split('/').pop() || `export_${job.id}`
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (e) {
    console.error('download failed', e)
    alert('下载失败，请查看任务错误信息')
  }
}

function startPolling() {
  stopPolling()
  pollTimer = setInterval(async () => {
    await loadJobs()
    const hasRunning = jobs.value.some((j) => j.status === 'running')
    if (!hasRunning) stopPolling()
  }, 3000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('zh-CN', { hour12: false })
}

onMounted(async () => {
  await Promise.all([loadJobs(), loadAssets()])
  if (jobs.value.some((j) => j.status === 'running')) {
    startPolling()
  }
})

onUnmounted(() => {
  stopPolling()
})
</script>
