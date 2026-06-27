<template>
  <div class="p-6 animate-fadeInUp">
    <!-- 头部 + 实时刷新 + 风险分布 -->
    <div class="flex items-start justify-between mb-4">
      <div>
        <h2
          class="text-xl cyber-heading-prefix"
          :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
        >审计日志</h2>
        <p class="text-xs mt-2" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
          // 全局行为水痕：实时流式追踪 · 高危脉冲告警 · SQL 语法高亮。
        </p>
      </div>

      <!-- 实时刷新开关 -->
      <div class="flex items-center gap-3">
        <div class="text-[10px]" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)', letterSpacing: '1px' }">
          LIVE
        </div>
        <div class="live-switch">
          <button
            v-for="opt in liveOptions"
            :key="opt.value"
            @click="setLive(opt.value)"
            :class="['live-opt', liveInterval === opt.value ? 'active' : '']"
          >{{ opt.label }}</button>
        </div>
        <span v-if="liveInterval > 0" class="live-indicator">
          <span class="live-dot"></span>
          {{ countdown }}s
        </span>
        <span v-else class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          ○ OFF
        </span>
      </div>
    </div>

    <!-- 风险分布条 -->
    <div class="cyber-card p-4 mb-4">
      <div class="flex items-center justify-between mb-2">
        <span
          class="text-[11px]"
          :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
        >▌ RISK DISTRIBUTION</span>
        <span class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          {{ logs.length }} ENTRIES · 最近 {{ limitedCount }} 条
        </span>
      </div>

      <!-- 堆叠条 -->
      <div class="risk-bar">
        <div
          class="rb-seg normal"
          :style="{ width: riskPercent.normal + '%' }"
          :title="`normal: ${riskCount.normal}`"
        ></div>
        <div
          class="rb-seg high"
          :style="{ width: riskPercent.high + '%' }"
          :title="`high: ${riskCount.high}`"
        ></div>
        <div
          class="rb-seg blocked"
          :style="{ width: riskPercent.blocked + '%' }"
          :title="`blocked: ${riskCount.blocked}`"
        ></div>
      </div>

      <!-- 图例 + 计数 -->
      <div class="flex items-center gap-5 mt-3 text-[11px]" :style="{ fontFamily: 'var(--font-code)' }">
        <span class="flex items-center gap-1.5">
          <span class="legend-dot normal"></span>
          <span :style="{ color: 'var(--text-secondary)' }">NORMAL</span>
          <span :style="{ color: 'var(--accent-green)' }">{{ riskCount.normal }}</span>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="legend-dot high"></span>
          <span :style="{ color: 'var(--text-secondary)' }">HIGH</span>
          <span :style="{ color: 'var(--accent-orange)' }">{{ riskCount.high }}</span>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="legend-dot blocked"></span>
          <span :style="{ color: 'var(--text-secondary)' }">BLOCKED</span>
          <span :style="{ color: 'var(--accent-magenta)' }">{{ riskCount.blocked }}</span>
        </span>
        <span class="ml-auto flex items-center gap-1.5" v-if="riskCount.high + riskCount.blocked > 0">
          <span class="pulse-warning"></span>
          <span :style="{ color: 'var(--accent-magenta)' }">⚠ {{ riskCount.high + riskCount.blocked }} ALERTS</span>
        </span>
      </div>
    </div>

    <!-- 筛选栏 -->
    <div class="cyber-card p-3 mb-4">
      <div class="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div>
          <label class="block text-[10px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">OPERATOR</label>
          <select v-model="filter.operator" @change="applyFilter" class="cyber-input">
            <option value="">全部</option>
            <option v-for="op in operatorOptions" :key="op" :value="op">{{ op }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[10px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">TARGET PROJECT</label>
          <select v-model="filter.target_project" @change="applyFilter" class="cyber-input">
            <option value="">全部</option>
            <option v-for="p in projectOptions" :key="p" :value="p">{{ p }}</option>
          </select>
        </div>

        <div>
          <label class="block text-[10px] mb-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">RISK LEVEL</label>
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
    </div>

    <!-- 日志流（终端日志风） -->
    <div class="cyber-card cyber-corners overflow-hidden">
      <!-- 流头 -->
      <div
        class="px-4 py-2 flex items-center justify-between"
        :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
      >
        <div class="flex items-center gap-2">
          <span class="traffic-dot" :style="{ background: 'var(--accent-magenta)' }"></span>
          <span class="traffic-dot" :style="{ background: 'var(--accent-orange)' }"></span>
          <span class="traffic-dot" :style="{ background: 'var(--accent-green)' }"></span>
          <span
            class="ml-2 text-[11px]"
            :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
          >▌ audit_stream.log</span>
        </div>
        <span class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          {{ liveInterval > 0 ? `tail -f · ${liveInterval}s` : 'static' }}
        </span>
      </div>

      <!-- 流体 -->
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

      <!-- 日志条目流 -->
      <div v-else class="log-stream">
        <div
          v-for="log in logs"
          :key="log.id"
          class="log-entry"
          :class="[isHighRisk(log.risk_level) ? 'alert' : '', expandedIds.has(log.id) ? 'expanded' : '']"
          @click="toggleExpand(log.id)"
        >
          <!-- 左侧脉冲条（高危/拦截） -->
          <div class="alert-bar" v-if="isHighRisk(log.risk_level)"></div>

          <!-- 主内容 -->
          <div class="log-main">
            <!-- 第一行：时间 / 操作人 / IP / 目标库 / 动作 / 风险 / 行数 -->
            <div class="log-row-1">
              <span class="log-time">{{ formatTime(log.created_at) }}</span>
              <span class="log-sep">│</span>
              <span class="log-operator">{{ log.operator }}</span>
              <span class="log-sep">│</span>
              <span class="log-ip">{{ log.ip_address }}</span>
              <span class="log-sep">│</span>
              <span class="log-target">
                <span :style="{ color: 'var(--accent-cyan)' }">{{ log.target_project }}</span>
                <span :style="{ color: 'var(--text-muted)' }">/{{ log.target_db }}</span>
              </span>
              <span class="log-sep">│</span>
              <span class="log-action">{{ log.action }}</span>
              <span class="log-sep">│</span>
              <span class="log-risk">
                <span class="risk-dot" :class="log.risk_level"></span>
                {{ log.risk_level }}
              </span>
              <span class="log-sep">│</span>
              <span class="log-rows">{{ log.affected_rows }} rows</span>
              <span class="log-id">#{{ log.id }}</span>
            </div>

            <!-- 第二行：SQL（语法高亮，单行截断） -->
            <div class="log-row-2">
              <span class="sql-prompt" :style="{ color: 'var(--accent-cyan)' }">❯</span>
              <span
                v-if="!expandedIds.has(log.id)"
                class="sql-line"
                v-html="highlightSql(truncateSql(log.executed_sql))"
              ></span>
              <span v-else class="sql-line expanded" v-html="highlightSql(log.executed_sql)"></span>
              <svg
                class="expand-chevron"
                :class="{ rotated: expandedIds.has(log.id) }"
                :style="{ color: 'var(--accent-cyan)' }"
                fill="none" stroke="currentColor" viewBox="0 0 24 24"
              >
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"/>
              </svg>
            </div>

            <!-- 展开后的操作栏 -->
            <div v-if="expandedIds.has(log.id)" class="log-actions" @click.stop>
              <button @click="copySql(log.executed_sql)" class="log-action-btn">
                ⎘ COPY SQL
              </button>
              <span class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
                // 完整 SQL 已展开 · {{ log.executed_sql.length }} chars
              </span>
            </div>
          </div>
        </div>

        <!-- 流底标记 -->
        <div
          class="py-3 text-center text-[10px]"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', borderTop: '1px solid var(--border)' }"
        >
          <span v-if="liveInterval > 0" class="loading-cursor">❯</span>
          {{ liveInterval > 0 ? 'STREAMING · 等待新日志...' : `EOF · 共 ${logs.length} 条` }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted, onUnmounted, watch } from 'vue'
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

// 实时刷新
const liveOptions = [
  { label: 'OFF', value: 0 },
  { label: '5s', value: 5 },
  { label: '10s', value: 10 },
  { label: '30s', value: 30 },
]
const liveInterval = ref(0)
const countdown = ref(0)
let liveTimer: ReturnType<typeof setInterval> | null = null
let countdownTimer: ReturnType<typeof setInterval> | null = null

const operatorOptions = computed(() => {
  const set = new Set(logs.value.map((l) => l.operator))
  return Array.from(set).sort()
})

const projectOptions = computed(() => {
  const set = new Set(logs.value.map((l) => l.target_project))
  return Array.from(set).sort()
})

const limitedCount = computed(() => Math.min(logs.value.length, limit))

// 风险分布
const riskCount = computed(() => {
  const c = { normal: 0, high: 0, blocked: 0 }
  for (const l of logs.value) {
    if (l.risk_level === 'blocked') c.blocked++
    else if (l.risk_level === 'high') c.high++
    else c.normal++
  }
  return c
})

const riskPercent = computed(() => {
  const total = logs.value.length || 1
  const c = riskCount.value
  return {
    normal: (c.normal / total) * 100,
    high: (c.high / total) * 100,
    blocked: (c.blocked / total) * 100,
  }
})

// SQL 关键字高亮
const KEYWORDS = [
  'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'BETWEEN',
  'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'ON', 'AS', 'GROUP BY', 'ORDER BY',
  'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'INSERT', 'INTO', 'VALUES',
  'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'DROP', 'ALTER', 'INDEX', 'VIEW',
  'IF', 'EXISTS', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'UNIQUE',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'COUNT', 'SUM', 'AVG', 'MAX', 'MIN',
  'ASC', 'DESC', 'TRUE', 'FALSE', 'WITH', 'RETURNING', 'TRUNCATE', 'GRANT', 'REVOKE',
]

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;')
    .replace(/"/g, '&quot;')
}

function highlightSql(sql: string): string {
  if (!sql) return ''
  let html = escapeHtml(sql)
  const strings: string[] = []
  html = html.replace(/(&#39;|&quot;)([^]*?)(\1)/g, (m) => {
    strings.push(m)
    return `\u0000${strings.length - 1}\u0000`
  })
  // 注释
  html = html.replace(/(--[^\n]*)/g, '<span style="color:#5a5a6e;font-style:italic">$1</span>')
  // 数字
  html = html.replace(/\b(\d+(\.\d+)?)\b/g, '<span style="color:#ff6b2d">$1</span>')
  // 关键字
  for (const kw of KEYWORDS) {
    const re = new RegExp(`\\b(${kw})\\b`, 'gi')
    html = html.replace(re, '<span style="color:#ff2d7b;font-weight:600">$1</span>')
  }
  // 字符串
  html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => {
    return `<span style="color:#39ff14">${strings[+i]}</span>`
  })
  return html
}

function isHighRisk(level: string): boolean {
  return level === 'high' || level === 'blocked'
}

function truncateSql(sql: string): string {
  const s = sql.replace(/\s+/g, ' ').trim()
  return s.length > 120 ? s.slice(0, 120) + '...' : s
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
  return d.toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-')
}

// ─── 实时刷新 ───
function setLive(seconds: number) {
  liveInterval.value = seconds
  if (liveTimer) {
    clearInterval(liveTimer)
    liveTimer = null
  }
  if (countdownTimer) {
    clearInterval(countdownTimer)
    countdownTimer = null
  }
  if (seconds > 0) {
    countdown.value = seconds
    liveTimer = setInterval(() => {
      loadLogs()
      countdown.value = seconds
    }, seconds * 1000)
    countdownTimer = setInterval(() => {
      if (countdown.value > 0) countdown.value--
    }, 1000)
  }
}

watch(liveInterval, () => {
  // 切换实时模式时重置 countdown
})

onMounted(() => {
  loadLogs()
})

onUnmounted(() => {
  if (liveTimer) clearInterval(liveTimer)
  if (countdownTimer) clearInterval(countdownTimer)
})
</script>

<style scoped>
/* ═══ 实时刷新开关 ═══ */
.live-switch {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 3px;
  overflow: hidden;
  background: var(--bg-elevated);
}
.live-opt {
  padding: 4px 10px;
  font-family: var(--font-code);
  font-size: 10px;
  letter-spacing: 1px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: all 0.15s ease;
}
.live-opt:hover {
  color: var(--text-primary);
}
.live-opt.active {
  color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.1);
  box-shadow: inset 0 -2px 0 var(--accent-cyan), 0 0 8px var(--glow-cyan);
}
.live-indicator {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-family: var(--font-code);
  font-size: 10px;
  color: var(--accent-green);
  letter-spacing: 0.5px;
}
.live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent-green);
  box-shadow: 0 0 6px var(--glow-green);
  animation: live-pulse 1.2s ease-in-out infinite;
}
@keyframes live-pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.4; transform: scale(0.8); }
}

/* ═══ 风险分布条 ═══ */
.risk-bar {
  display: flex;
  width: 100%;
  height: 10px;
  background: var(--bg-primary);
  border: 1px solid var(--border);
  border-radius: 2px;
  overflow: hidden;
}
.rb-seg {
  height: 100%;
  transition: width 0.4s ease;
  min-width: 0;
}
.rb-seg.normal {
  background: var(--accent-green);
  box-shadow: inset 0 0 4px rgba(0, 0, 0, 0.2);
}
.rb-seg.high {
  background: var(--accent-orange);
  box-shadow: inset 0 0 4px rgba(0, 0, 0, 0.2);
}
.rb-seg.blocked {
  background: var(--accent-magenta);
  box-shadow: inset 0 0 4px rgba(0, 0, 0, 0.2);
}
.legend-dot {
  width: 8px;
  height: 8px;
  border-radius: 2px;
  display: inline-block;
}
.legend-dot.normal { background: var(--accent-green); box-shadow: 0 0 4px var(--glow-green); }
.legend-dot.high { background: var(--accent-orange); box-shadow: 0 0 4px var(--glow-orange); }
.legend-dot.blocked { background: var(--accent-magenta); box-shadow: 0 0 4px var(--glow-magenta); }
.pulse-warning {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent-magenta);
  box-shadow: 0 0 8px var(--glow-magenta);
  animation: warn-pulse 0.8s ease-in-out infinite;
}
@keyframes warn-pulse {
  0%, 100% { transform: scale(1); opacity: 1; }
  50% { transform: scale(1.5); opacity: 0.5; }
}

/* ═══ 日志流 ═══ */
.traffic-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  opacity: 0.7;
  display: inline-block;
}
.log-stream {
  font-family: var(--font-code);
}
.log-entry {
  display: flex;
  align-items: stretch;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
  transition: background 0.15s ease;
  position: relative;
}
.log-entry:hover {
  background: var(--bg-hover);
}
.log-entry.expanded {
  background: rgba(0, 240, 255, 0.03);
}
.log-entry.alert .log-main {
  background: rgba(255, 45, 123, 0.04);
}
.log-entry.alert:hover .log-main {
  background: rgba(255, 45, 123, 0.08);
}

/* 左侧脉冲条 */
.alert-bar {
  width: 3px;
  flex-shrink: 0;
  background: var(--accent-magenta);
  box-shadow: 0 0 8px var(--glow-magenta);
  animation: alert-pulse 1.5s ease-in-out infinite;
}
@keyframes alert-pulse {
  0%, 100% { box-shadow: 0 0 8px var(--glow-magenta); opacity: 1; }
  50% { box-shadow: 0 0 16px var(--glow-magenta); opacity: 0.7; }
}

.log-main {
  flex: 1;
  padding: 8px 12px;
  min-width: 0;
}

/* 第一行 */
.log-row-1 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}
.log-time {
  color: var(--accent-cyan);
  letter-spacing: 0.5px;
}
.log-sep {
  color: var(--text-muted);
  opacity: 0.4;
}
.log-operator {
  color: var(--text-primary);
  font-weight: 600;
}
.log-ip {
  color: var(--text-muted);
}
.log-target {
  letter-spacing: 0.3px;
}
.log-action {
  color: var(--text-secondary);
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: 2px;
  font-size: 9px;
}
.log-risk {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9px;
  letter-spacing: 0.5px;
}
.risk-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.risk-dot.normal {
  background: var(--accent-green);
  box-shadow: 0 0 4px var(--glow-green);
}
.risk-dot.high {
  background: var(--accent-orange);
  box-shadow: 0 0 4px var(--glow-orange);
  animation: warn-pulse 1.2s ease-in-out infinite;
}
.risk-dot.blocked {
  background: var(--accent-magenta);
  box-shadow: 0 0 6px var(--glow-magenta);
  animation: alert-pulse 0.8s ease-in-out infinite;
}
.log-rows {
  color: var(--text-muted);
}
.log-id {
  margin-left: auto;
  color: var(--text-muted);
  opacity: 0.6;
  font-size: 9px;
}

/* 第二行 SQL */
.log-row-2 {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
}
.sql-prompt {
  flex-shrink: 0;
  font-weight: 700;
}
.sql-line {
  flex: 1;
  color: var(--text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.5;
}
.sql-line.expanded {
  white-space: pre-wrap;
  word-break: break-all;
  overflow: visible;
}
.expand-chevron {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  margin-top: 2px;
  transition: transform 0.2s ease;
  opacity: 0.6;
}
.expand-chevron.rotated {
  transform: rotate(90deg);
  opacity: 1;
}

/* 展开操作栏 */
.log-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--border);
}
.log-action-btn {
  font-family: var(--font-code);
  font-size: 10px;
  letter-spacing: 1px;
  color: var(--accent-cyan);
  padding: 3px 8px;
  border: 1px solid var(--border-accent);
  border-radius: 2px;
  background: rgba(0, 240, 255, 0.05);
  cursor: pointer;
  transition: all 0.15s ease;
}
.log-action-btn:hover {
  background: rgba(0, 240, 255, 0.12);
  box-shadow: 0 0 8px var(--glow-cyan);
}

/* loading 光标 */
.loading-cursor {
  color: var(--accent-cyan);
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}
</style>
