<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-1">审计日志</h2>
    <p class="text-gray-600 text-sm mb-4">
      全局行为水痕：时间 / 操作人 / IP / 目标库 / SQL / 影响行数。
    </p>

    <!-- 筛选栏 -->
    <div class="bg-white rounded-lg shadow p-4 mb-4">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
        <!-- 操作人 -->
        <div>
          <label class="block text-xs text-gray-500 mb-1">操作人</label>
          <select
            v-model="filter.operator"
            @change="applyFilter"
            class="w-full px-2 py-1.5 border rounded text-sm bg-white"
          >
            <option value="">全部</option>
            <option v-for="op in operatorOptions" :key="op" :value="op">{{ op }}</option>
          </select>
        </div>

        <!-- 目标项目 -->
        <div>
          <label class="block text-xs text-gray-500 mb-1">目标项目</label>
          <select
            v-model="filter.target_project"
            @change="applyFilter"
            class="w-full px-2 py-1.5 border rounded text-sm bg-white"
          >
            <option value="">全部</option>
            <option v-for="p in projectOptions" :key="p" :value="p">{{ p }}</option>
          </select>
        </div>

        <!-- 风险等级 -->
        <div>
          <label class="block text-xs text-gray-500 mb-1">风险等级</label>
          <select
            v-model="filter.risk_level"
            @change="applyFilter"
            class="w-full px-2 py-1.5 border rounded text-sm bg-white"
          >
            <option value="">全部</option>
            <option value="normal">normal 正常</option>
            <option value="high">high 高危</option>
            <option value="blocked">blocked 已拦截</option>
          </select>
        </div>

        <!-- 操作按钮 -->
        <div class="flex items-end gap-2">
          <button
            @click="resetFilter"
            class="px-3 py-1.5 border rounded text-sm hover:bg-gray-50"
          >
            重置
          </button>
          <button
            @click="loadLogs"
            class="px-3 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
          >
            刷新
          </button>
        </div>
      </div>

      <!-- 统计 -->
      <div class="mt-3 flex gap-4 text-xs text-gray-500">
        <span>共 {{ logs.length }} 条</span>
        <span class="text-red-600">高危/拦截: {{ highRiskCount }}</span>
        <span class="text-gray-400">最近 {{ limitedCount }} 条</span>
      </div>
    </div>

    <!-- 日志列表 -->
    <div class="bg-white rounded-lg shadow overflow-hidden">
      <div v-if="loading" class="py-12 text-center text-gray-400">加载中...</div>
      <div v-else-if="logs.length === 0" class="py-12 text-center text-gray-400">
        暂无审计日志
      </div>
      <table v-else class="w-full text-sm">
        <thead class="bg-gray-50 text-gray-600">
          <tr>
            <th class="text-left p-3 w-20">ID</th>
            <th class="text-left p-3 w-32">时间</th>
            <th class="text-left p-3 w-24">操作人</th>
            <th class="text-left p-3 w-32">IP</th>
            <th class="text-left p-3 w-40">目标库</th>
            <th class="text-left p-3 w-20">动作</th>
            <th class="text-left p-3 w-24">风险等级</th>
            <th class="text-right p-3 w-20">影响行数</th>
            <th class="text-left p-3">SQL 语句</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="log in logs" :key="log.id">
            <tr
              :class="[
                'border-t hover:bg-gray-50 cursor-pointer',
                isHighRisk(log.risk_level) ? 'bg-red-50/50' : '',
              ]"
              @click="toggleExpand(log.id)"
            >
              <td class="p-3 text-gray-400 text-xs">{{ log.id }}</td>
              <td class="p-3 text-gray-500 text-xs font-mono">{{ formatTime(log.created_at) }}</td>
              <td class="p-3 font-medium">{{ log.operator }}</td>
              <td class="p-3 text-gray-500 font-mono text-xs">{{ log.ip_address }}</td>
              <td class="p-3 font-mono text-xs">
                <div>{{ log.target_project }}</div>
                <div class="text-gray-400">{{ log.target_db }}</div>
              </td>
              <td class="p-3">
                <span class="px-1.5 py-0.5 rounded text-xs bg-gray-100 text-gray-600 uppercase">
                  {{ log.action }}
                </span>
              </td>
              <td class="p-3">
                <span :class="['px-2 py-0.5 rounded text-xs font-medium', riskClass(log.risk_level)]">
                  {{ log.risk_level }}
                </span>
              </td>
              <td class="p-3 text-right text-gray-500 font-mono">{{ log.affected_rows }}</td>
              <td class="p-3 font-mono text-xs">
                <div class="flex items-center gap-1">
                  <span class="flex-1 truncate text-gray-600" :title="log.executed_sql">
                    {{ truncateSql(log.executed_sql) }}
                  </span>
                  <svg
                    :class="['w-3 h-3 text-gray-400 transition-transform', expandedIds.has(log.id) ? 'rotate-90' : '']"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
              </td>
            </tr>
            <!-- 展开行：完整 SQL -->
            <tr v-if="expandedIds.has(log.id)" class="bg-gray-900">
              <td colspan="9" class="p-4">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-gray-400 text-xs">完整 SQL（日志 #{{ log.id }}）</span>
                  <button
                    @click.stop="copySql(log.executed_sql)"
                    class="text-xs text-blue-400 hover:text-blue-300"
                  >
                    复制
                  </button>
                </div>
                <pre class="text-green-400 text-xs font-mono whitespace-pre-wrap break-all max-h-64 overflow-y-auto">{{ log.executed_sql }}</pre>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { auditApi } from '@/api'

interface AuditLog {
  id: number
  operator: string
  ip_address: string
  target_project: string
  target_db: string
  action: string
  executed_sql: string
  affected_rows: number
  risk_level: string
  created_at: string
}

const logs = ref<AuditLog[]>([])
const loading = ref(false)
const expandedIds = ref<Set<number>>(new Set())

const filter = reactive({
  operator: '',
  target_project: '',
  risk_level: '',
})

const limit = 200

const operatorOptions = computed(() => {
  const set = new Set(logs.value.map((l) => l.operator))
  return Array.from(set).sort()
})

const projectOptions = computed(() => {
  const set = new Set(logs.value.map((l) => l.target_project))
  return Array.from(set).sort()
})

const highRiskCount = computed(() => {
  return logs.value.filter((l) => isHighRisk(l.risk_level)).length
})

const limitedCount = computed(() => Math.min(logs.value.length, limit))

function isHighRisk(level: string): boolean {
  return level === 'high' || level === 'blocked'
}

function riskClass(level: string): string {
  switch (level) {
    case 'blocked':
      return 'bg-red-100 text-red-800 font-semibold'
    case 'high':
      return 'bg-orange-100 text-orange-700 font-semibold'
    case 'normal':
    default:
      return 'bg-gray-50 text-gray-600'
  }
}

function truncateSql(sql: string): string {
  const s = sql.replace(/\s+/g, ' ').trim()
  return s.length > 60 ? s.slice(0, 60) + '...' : s
}

function toggleExpand(id: number) {
  if (expandedIds.value.has(id)) {
    expandedIds.value.delete(id)
  } else {
    expandedIds.value.add(id)
  }
}

async function copySql(sql: string) {
  try {
    await navigator.clipboard.writeText(sql)
  } catch (e) {
    console.warn('copy failed', e)
  }
}

async function loadLogs() {
  loading.value = true
  try {
    const params: any = { limit }
    if (filter.operator) params.operator = filter.operator
    if (filter.target_project) params.target_project = filter.target_project
    if (filter.risk_level) params.risk_level = filter.risk_level
    const res = await auditApi.list(params)
    logs.value = res.data
    expandedIds.value.clear()
  } catch (e) {
    console.error('load logs failed', e)
  } finally {
    loading.value = false
  }
}

function applyFilter() {
  loadLogs()
}

function resetFilter() {
  filter.operator = ''
  filter.target_project = ''
  filter.risk_level = ''
  loadLogs()
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString('zh-CN', { hour12: false })
}

onMounted(() => {
  loadLogs()
})
</script>
