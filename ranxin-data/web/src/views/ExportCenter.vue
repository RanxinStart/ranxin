<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2 class="text-xl font-semibold">导出中心</h2>
        <p class="text-gray-600 text-sm mt-1">异步导出任务列表。大数据量导出走后台流式处理。</p>
      </div>
      <div class="flex gap-2">
        <button
          @click="loadJobs"
          class="px-3 py-1.5 border border-gray-300 rounded text-sm hover:bg-gray-50"
        >
          刷新
        </button>
        <button
          v-if="assets.length > 0"
          @click="openCreateDialog"
          class="px-3 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
        >
          + 创建导出
        </button>
      </div>
    </div>

    <!-- 任务列表 -->
    <div class="bg-white rounded-lg shadow overflow-hidden">
      <div v-if="loading" class="py-12 text-center text-gray-400">加载中...</div>
      <div v-else-if="jobs.length === 0" class="py-12 text-center text-gray-400">
        暂无导出任务，点击「创建导出」开始
      </div>
      <table v-else class="w-full text-sm">
        <thead class="bg-gray-50 text-gray-600">
          <tr>
            <th class="text-left p-3">ID</th>
            <th class="text-left p-3">任务名</th>
            <th class="text-left p-3">目标</th>
            <th class="text-left p-3">类型</th>
            <th class="text-left p-3 w-48">状态</th>
            <th class="text-right p-3">大小</th>
            <th class="text-left p-3">创建时间</th>
            <th class="text-left p-3">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="job in jobs" :key="job.id" class="border-t hover:bg-gray-50">
            <td class="p-3 text-gray-500">{{ job.id }}</td>
            <td class="p-3 font-medium">{{ job.task_name }}</td>
            <td class="p-3 font-mono text-xs">
              <div>{{ job.target_project }}</div>
              <div class="text-gray-400">{{ job.target_db }}</div>
            </td>
            <td class="p-3 uppercase text-xs">{{ job.export_kind }}</td>
            <td class="p-3">
              <StatusBadge :status="job.status" />
            </td>
            <td class="p-3 text-right text-gray-500">
              {{ job.file_size ? formatSize(job.file_size) : '-' }}
            </td>
            <td class="p-3 text-gray-500 text-xs">{{ formatTime(job.created_at) }}</td>
            <td class="p-3">
              <button
                v-if="job.status === 'success' && job.file_path"
                @click="download(job)"
                class="text-blue-600 hover:underline text-sm"
              >
                下载
              </button>
              <span v-else-if="job.status === 'failed'" class="text-red-500 text-xs" :title="job.error_log || ''">
                查看错误
              </span>
              <span v-else class="text-gray-400 text-xs">等待中</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 创建导出弹窗 -->
    <div v-if="showCreate" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50" @click.self="closeCreateDialog">
      <div class="bg-white rounded-lg shadow-xl w-full max-w-lg mx-4">
        <div class="px-5 py-4 border-b">
          <h3 class="font-semibold">创建导出任务</h3>
        </div>
        <div class="px-5 py-4 space-y-4">
          <!-- 任务名 -->
          <div>
            <label class="block text-sm text-gray-600 mb-1">任务名</label>
            <input
              v-model="form.taskName"
              type="text"
              placeholder="例如：用户表备份_20260627"
              class="w-full px-3 py-2 border rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <!-- 资产选择 -->
          <div>
            <label class="block text-sm text-gray-600 mb-1">目标资产</label>
            <select
              v-model="form.assetId"
              @change="onAssetChange"
              class="w-full px-3 py-2 border rounded text-sm bg-white"
            >
              <option :value="0" disabled>请选择资产</option>
              <option v-for="a in assets" :key="a.id" :value="a.id">
                {{ a.project_name }} / {{ a.db_schema }}
              </option>
            </select>
          </div>

          <!-- 导出类型 -->
          <div>
            <label class="block text-sm text-gray-600 mb-1">导出格式</label>
            <div class="flex gap-4">
              <label v-for="k in ['csv', 'sql']" :key="k" class="flex items-center gap-1.5 text-sm">
                <input type="radio" :value="k" v-model="form.exportKind" />
                <span class="uppercase">{{ k }}</span>
              </label>
              <label class="flex items-center gap-1.5 text-sm text-gray-400">
                <input type="radio" value="xlsx" v-model="form.exportKind" disabled />
                <span class="uppercase">xlsx (未实现)</span>
              </label>
            </div>
          </div>

          <!-- 数据源类型 -->
          <div>
            <label class="block text-sm text-gray-600 mb-1">数据源</label>
            <div class="flex gap-4">
              <label class="flex items-center gap-1.5 text-sm">
                <input type="radio" value="table" v-model="form.sourceType" />
                <span>整张表</span>
              </label>
              <label class="flex items-center gap-1.5 text-sm">
                <input type="radio" value="query" v-model="form.sourceType" />
                <span>自定义 SQL</span>
              </label>
            </div>
          </div>

          <!-- 表选择 -->
          <div v-if="form.sourceType === 'table'">
            <label class="block text-sm text-gray-600 mb-1">表名</label>
            <select v-model="form.tableName" class="w-full px-3 py-2 border rounded text-sm bg-white" :disabled="loadingTables">
              <option value="" disabled>{{ loadingTables ? '加载中...' : '请选择表' }}</option>
              <option v-for="t in tables" :key="t" :value="t">{{ t }}</option>
            </select>
          </div>

          <!-- 自定义 SQL -->
          <div v-if="form.sourceType === 'query'">
            <label class="block text-sm text-gray-600 mb-1">SQL 查询语句（仅允许 SELECT）</label>
            <textarea
              v-model="form.sql"
              rows="4"
              placeholder="SELECT * FROM users WHERE created_at > '2026-01-01'"
              class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            ></textarea>
          </div>

          <!-- 错误提示 -->
          <div v-if="formError" class="text-red-600 text-sm bg-red-50 px-3 py-2 rounded">
            {{ formError }}
          </div>
        </div>
        <div class="px-5 py-3 border-t flex justify-end gap-2 bg-gray-50">
          <button @click="closeCreateDialog" class="px-4 py-1.5 text-sm hover:bg-gray-100 rounded">
            取消
          </button>
          <button
            @click="submitCreate"
            :disabled="submitting"
            class="px-4 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
          >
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
  exportKind: 'csv',
  sourceType: 'table' as 'table' | 'query',
  tableName: '',
  sql: '',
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
    exportKind: 'csv',
    sourceType: 'table',
    tableName: '',
    sql: '',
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
  if (form.value.sourceType === 'table') {
    if (!form.value.tableName) return '请选择表'
  } else {
    const sql = form.value.sql.trim()
    if (!sql) return '请输入 SQL 语句'
    if (!/^select\s/i.test(sql)) return '只允许 SELECT 查询'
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
    const payload: any = {
      task_name: form.value.taskName.trim(),
      asset_id: form.value.assetId,
      export_kind: form.value.exportKind,
      source:
        form.value.sourceType === 'table'
          ? { type: 'table', name: form.value.tableName }
          : { type: 'query', sql: form.value.sql.trim() },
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
