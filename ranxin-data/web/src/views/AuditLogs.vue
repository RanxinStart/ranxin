<template>
  <div class="p-6 animate-fadeInUp">
    <h2
      class="text-xl cyber-heading-prefix"
      :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
    >审计日志</h2>
    <p class="text-xs mt-2 mb-4" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
      // 全局行为水痕：时间 / 操作人 / IP / 目标库 / SQL / 影响行数。
    </p>

    <!-- 筛选栏 -->
    <div class="cyber-card p-4 mb-4">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label class="block text-[11px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">OPERATOR</label>
          <select v-model="filter.operator" @change="applyFilter" class="cyber-input">
            <option value="">全部</option>
            <option v-for="op in operatorOptions" :key="op" :value="op">{{ op }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">TARGET PROJECT</label>
          <select v-model="filter.target_project" @change="applyFilter" class="cyber-input">
            <option value="">全部</option>
            <option v-for="p in projectOptions" :key="p" :value="p">{{ p }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[11px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">RISK LEVEL</label>
          <select v-model="filter.risk_level" @change="applyFilter" class="cyber-input">
            <option value="">全部</option>
            <option value="normal">normal 正常</option>
            <option value="high">high 高危</option>
            <option value="blocked">blocked 已拦截</option>
          </select>
        </div>

        <div class="flex items-end gap-2">
          <button @click="resetFilter" class="cyber-btn cyber-btn-ghost flex-1">重置</button>
          <button @click="loadLogs" class="cyber-btn cyber-btn-primary flex-1">↻ 刷新</button>
        </div>
      </div>

      <!-- 统计 -->
      <div class="mt-3 flex gap-4 text-[11px]" :style="{ fontFamily: 'var(--font-code)' }">
        <span :style="{ color: 'var(--text-muted)' }">// 共 {{ logs.length }} 条</span>
        <span :style="{ color: 'var(--accent-magenta)' }">⚠ 高危/拦截: {{ highRiskCount }}</span>
        <span :style="{ color: 'var(--text-muted)' }">最近 {{ limitedCount }} 条</span>
      </div>
    </div>

    <!-- 日志列表 -->
    <div class="cyber-card cyber-corners overflow-hidden">
      <div
        v-if="loading"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING LOGS...
      </div>
      <div
        v-else-if="logs.length === 0"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <div :style="{ color: 'var(--accent-magenta)', fontSize: '28px' }">∅</div>
        <p class="mt-2">// 暂无审计日志</p>
      </div>
      <table v-else class="cyber-table">
        <thead>
          <tr>
            <th class="w-20">ID</th>
            <th class="w-32">时间</th>
            <th class="w-24">操作人</th>
            <th class="w-32">IP</th>
            <th class="w-40">目标库</th>
            <th class="w-20">动作</th>
            <th class="w-24">风险</th>
            <th class="w-20">行数</th>
            <th>SQL 语句</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="log in logs" :key="log.id">
            <tr
              :class="['log-row', isHighRisk(log.risk_level) ? 'high-risk' : '']"
              @click="toggleExpand(log.id)"
            >
              <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ log.id }}</td>
              <td class="text-xs" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">{{ formatTime(log.created_at) }}</td>
              <td :style="{ color: 'var(--text-primary)', fontWeight: 600 }">{{ log.operator }}</td>
              <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ log.ip_address }}</td>
              <td class="text-xs" :style="{ fontFamily: 'var(--font-code)' }">
                <div :style="{ color: 'var(--accent-cyan)' }">{{ log.target_project }}</div>
                <div :style="{ color: 'var(--text-muted)' }">{{ log.target_db }}</div>
              </td>
              <td>
                <span class="cyber-tag cyber-tag-muted">{{ log.action }}</span>
              </td>
              <td>
                <span :class="['cyber-tag', riskClass(log.risk_level)]">{{ log.risk_level }}</span>
              </td>
              <td class="text-xs text-right" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">{{ log.affected_rows }}</td>
              <td class="text-xs" :style="{ fontFamily: 'var(--font-code)' }">
                <div class="flex items-center gap-1">
                  <span
                    class="flex-1 truncate"
                    :style="{ color: 'var(--text-secondary)' }"
                    :title="log.executed_sql"
                  >{{ truncateSql(log.executed_sql) }}</span>
                  <svg
                    :class="['w-3 h-3 transition-transform', expandedIds.has(log.id) ? 'rotate-90' : '']"
                    :style="{ color: 'var(--accent-cyan)' }"
                    fill="none" stroke="currentColor" viewBox="0 0 24 24"
                  >
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
                  </svg>
                </div>
              </td>
            </tr>
            <!-- 展开行：完整 SQL -->
            <tr v-if="expandedIds.has(log.id)" class="expand-row">
              <td colspan="9" class="p-4">
                <div class="flex items-center justify-between mb-2">
                  <span class="text-[11px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
                    // 完整 SQL（日志 #{{ log.id }}）
                  </span>
                  <button
                    @click.stop="copySql(log.executed_sql)"
                    class="text-[11px]"
                    :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-code)' }"
                  >⎘ 复制</button>
                </div>
                <pre
                  class="text-xs whitespace-pre-wrap break-all max-h-64 overflow-y-auto"
                  :style="{ color: 'var(--accent-green)', fontFamily: 'var(--font-code)' }"
                >{{ log.executed_sql }}</pre>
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
      return 'cyber-tag-magenta'
    case 'high':
      return 'cyber-tag-orange'
    case 'normal':
    default:
      return 'cyber-tag-muted'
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

<style scoped>
.log-row {
  cursor: pointer;
}
.log-row.high-risk td {
  background: rgba(255, 45, 123, 0.05) !important;
}
.log-row.high-risk:hover td {
  background: rgba(255, 45, 123, 0.1) !important;
}
.expand-row td {
  background: var(--bg-primary) !important;
  border-bottom: 1px solid var(--border-accent);
}
</style>
