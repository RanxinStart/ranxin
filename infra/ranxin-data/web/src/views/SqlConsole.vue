<template>
  <div class="sql-ide flex flex-col h-screen overflow-hidden">
    <!-- ═══ TOP BAR · 标题 + 资产标签 + 操作 ═══ -->
    <header
      class="shrink-0 px-4 pt-3 pb-2"
      :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }"
    >
      <div class="flex items-center justify-between mb-2">
        <div class="flex items-center gap-3">
          <span
            class="text-lg"
            :style="{ color: 'var(--accent-cyan)', textShadow: '0 0 12px var(--glow-cyan)' }"
          >◈</span>
          <h2
            class="text-sm cyber-heading-prefix"
            :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
          >SQL TERMINAL</h2>
          <span
            class="text-[10px] px-2 py-0.5 rounded"
            :style="{
              color: 'var(--accent-magenta)',
              border: '1px solid rgba(255,45,123,0.4)',
              fontFamily: 'var(--font-code)',
              letterSpacing: '1px',
            }"
          >SELECT-ONLY</span>
        </div>
        <div class="flex items-center gap-2 text-[10px]" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">
          <span class="flex items-center gap-1">
            <span class="w-1.5 h-1.5 rounded-full" :style="{ background: 'var(--accent-green)', boxShadow: '0 0 6px var(--glow-green)' }"></span>
            CONNECTED
          </span>
          <span>·</span>
          <span>{{ assets.length }} ASSETS</span>
        </div>
      </div>

      <!-- 资产标签栏（紧凑横滚） -->
      <div class="flex items-center gap-2">
        <span
          class="text-[10px] shrink-0"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }"
        >❯ ASSET</span>
        <div class="asset-tabs flex gap-1.5 overflow-x-auto flex-1 pb-1">
          <button
            v-for="a in assets"
            :key="a.id"
            @click="selectAsset(a.id)"
            :class="['asset-tab', a.id === assetId ? 'active' : '']"
            :title="a.db_host + ':' + a.db_port"
          >
            <span class="dot"></span>
            <span class="name">{{ a.project_name }}</span>
            <span class="sep">/</span>
            <span class="schema">{{ a.db_schema }}</span>
          </button>
          <button
            v-if="assets.length === 0"
            class="text-[11px] px-3 py-1"
            :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
          >// 暂无资产，请先到资产中心登记</button>
        </div>
      </div>
    </header>

    <!-- ═══ BODY · 历史 + 编辑器/结果 ═══ -->
    <div class="flex-1 flex overflow-hidden">
      <!-- ─── 左侧：查询历史侧栏 ─── -->
      <aside
        class="history-pane shrink-0 flex flex-col"
        :style="{ width: historyCollapsed ? '36px' : '260px', borderRight: '1px solid var(--border)', background: 'var(--bg-surface)', transition: 'width var(--transition-base)' }"
      >
        <div
          class="px-3 py-2 flex items-center justify-between shrink-0"
          :style="{ borderBottom: '1px solid var(--border)' }"
        >
          <span
            v-if="!historyCollapsed"
            class="text-[11px]"
            :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
          >▌ HISTORY</span>
          <button
            @click="historyCollapsed = !historyCollapsed"
            class="text-xs hover:opacity-80"
            :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            :title="historyCollapsed ? '展开历史' : '收起历史'"
          >{{ historyCollapsed ? '❯' : '❮' }}</button>
        </div>

        <template v-if="!historyCollapsed">
          <!-- 搜索 + 清空 -->
          <div class="px-2 py-2 shrink-0 flex gap-1">
            <input
              v-model="historySearch"
              placeholder="搜索 SQL..."
              class="cyber-input-mini flex-1"
            />
            <button
              v-if="history.length > 0"
              @click="clearHistory"
              class="text-[10px] px-2"
              :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }"
              title="清空历史"
            >✕</button>
          </div>

          <!-- 列表 -->
          <div class="flex-1 overflow-y-auto history-list">
            <div
              v-if="filteredHistory.length === 0"
              class="px-3 py-8 text-center text-[10px]"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >
              <div :style="{ color: 'var(--accent-magenta)', fontSize: '22px' }">∅</div>
              <p class="mt-1">// {{ history.length === 0 ? '暂无历史' : '无匹配项' }}</p>
            </div>
            <button
              v-for="h in filteredHistory"
              :key="h.id"
              @click="reuseHistory(h)"
              class="history-item"
              :title="h.sql"
            >
              <div class="flex items-center gap-1.5 mb-1">
                <span
                  class="status-dot"
                  :class="h.status"
                ></span>
                <span class="time">{{ formatRelative(h.createdAt) }}</span>
                <span class="ml-auto elapsed" :class="elapsedClass(h.elapsedMs)">{{ h.elapsedMs }}ms</span>
              </div>
              <div class="sql-snippet">{{ snippet(h.sql) }}</div>
              <div class="asset-line">{{ h.assetName }} · {{ h.rowCount }} rows</div>
            </button>
          </div>
        </template>
      </aside>

      <!-- ─── 右侧：编辑器 + 分隔条 + 结果 ─── -->
      <section class="flex-1 flex flex-col overflow-hidden" :style="{ background: 'var(--bg-primary)' }">
        <!-- 编辑器区 -->
        <div class="editor-wrap flex flex-col overflow-hidden" :style="{ height: editorHeight + 'px' }">
          <!-- 编辑器标题栏（窗口控制点风） -->
          <div
            class="editor-title px-3 py-1.5 flex items-center justify-between shrink-0"
            :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
          >
            <div class="flex items-center gap-2">
              <span class="traffic-dot" :style="{ background: 'var(--accent-magenta)' }"></span>
              <span class="traffic-dot" :style="{ background: 'var(--accent-orange)' }"></span>
              <span class="traffic-dot" :style="{ background: 'var(--accent-green)' }"></span>
              <span
                class="ml-2 text-[11px]"
                :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }"
              >query.sql</span>
              <span
                v-if="currentAsset"
                class="text-[10px] px-1.5 py-0.5 rounded"
                :style="{
                  color: 'var(--accent-cyan)',
                  border: '1px solid var(--border-accent)',
                  fontFamily: 'var(--font-code)',
                  marginLeft: '6px',
                }"
              >{{ currentAsset.project_name }}/{{ currentAsset.db_schema }}</span>
            </div>
            <div class="flex items-center gap-1">
              <button @click="formatSql" class="editor-mini-btn" title="格式化">FORMAT</button>
              <button @click="clearSql" class="editor-mini-btn" title="清空">CLEAR</button>
              <button
                @click="execute"
                :disabled="executing || !assetId || !sql.trim()"
                class="run-btn"
              >
                <span class="run-icon">▶</span>
                <span>{{ executing ? 'RUNNING' : 'RUN' }}</span>
                <span class="kbd">⌃↵</span>
              </button>
            </div>
          </div>

          <!-- 编辑器主体（高亮 + textarea 叠层） -->
          <div class="relative flex-1 overflow-hidden" :style="{ background: 'var(--bg-primary)' }">
            <pre
              class="absolute inset-0 px-3 py-2 overflow-auto pointer-events-none whitespace-pre-wrap break-all text-sm"
              :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-primary)', lineHeight: '1.6' }"
              aria-hidden="true"
              v-html="highlightedSql"
            ></pre>
            <textarea
              v-model="sql"
              @keydown.ctrl.enter="execute"
              @keydown.meta.enter="execute"
              spellcheck="false"
              class="absolute inset-0 px-3 py-2 w-full h-full resize-none outline-none whitespace-pre-wrap break-all text-sm"
              :style="{
                background: 'transparent',
                color: 'transparent',
                caretColor: 'var(--accent-cyan)',
                fontFamily: 'var(--font-code)',
                lineHeight: '1.6',
              }"
              placeholder="-- 输入 SELECT 语句，Ctrl+Enter 执行
SELECT * FROM users LIMIT 10;"
            ></textarea>
          </div>
        </div>

        <!-- 可拖拽分隔条 -->
        <div
          class="splitter shrink-0"
          @mousedown="onSplitterDown"
          :class="{ active: splitterDragging }"
        >
          <div class="splitter-grip"></div>
        </div>

        <!-- 结果区 -->
        <div class="result-wrap flex-1 flex flex-col overflow-hidden" :style="{ background: 'var(--bg-primary)' }">
          <!-- 结果标题栏 + 耗时趋势 -->
          <div
            class="px-3 py-1.5 flex items-center justify-between shrink-0"
            :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
          >
            <div class="flex items-center gap-3">
              <span
                class="text-[11px]"
                :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
              >▌ RESULT</span>
              <span v-if="result" class="text-[10px]" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
                {{ result.rows.length }} rows · <span :style="{ color: 'var(--accent-green)' }">{{ result.elapsed_ms }}ms</span>
              </span>
              <span v-else-if="errorMsg" class="text-[10px]" :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }">
                ⚠ ERROR
              </span>
              <span v-else class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
                // idle
              </span>
            </div>

            <!-- 耗时趋势条 -->
            <div class="flex items-center gap-2">
              <span class="text-[9px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">LATENCY</span>
              <div class="trend-chart">
                <div
                  v-for="(t, i) in trendBars"
                  :key="i"
                  class="trend-bar"
                  :style="{ height: t.height + '%', background: t.color, boxShadow: '0 0 4px ' + t.color }"
                  :title="t.elapsed + 'ms · ' + t.asset"
                ></div>
                <div v-if="trendBars.length === 0" class="text-[9px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">—</div>
              </div>
            </div>
          </div>

          <!-- 错误提示 -->
          <div
            v-if="errorMsg"
            class="m-3 px-3 py-2 rounded shrink-0"
            :style="{
              background: 'rgba(255, 45, 123, 0.08)',
              border: '1px solid rgba(255, 45, 123, 0.4)',
              boxShadow: '0 0 12px var(--glow-magenta)',
            }"
          >
            <div class="text-[11px] mb-1" :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-heading)', letterSpacing: '1px' }">⚠ QUERY FAILED</div>
            <pre class="text-xs whitespace-pre-wrap" :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }">{{ errorMsg }}</pre>
          </div>

          <!-- 结果内容 -->
          <div class="flex-1 overflow-auto">
            <div
              v-if="executing"
              class="h-full flex items-center justify-center text-sm"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >
              <span class="loading-cursor">❯</span> QUERY RUNNING...
            </div>
            <div
              v-else-if="!result"
              class="h-full flex flex-col items-center justify-center text-sm gap-2"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >
              <div :style="{ color: 'var(--accent-cyan)', fontSize: '32px', opacity: 0.4 }">❯_</div>
              <p>// 等待执行查询</p>
              <p style="font-size: 10px; color: var(--text-muted); font-family: var(--font-code);">Ctrl+Enter 触发执行</p>
            </div>
            <div
              v-else-if="result.rows.length === 0"
              class="h-full flex items-center justify-center text-sm"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >// 查询成功，无数据返回</div>
            <table v-else class="cyber-table">
              <thead class="sticky-head">
                <tr>
                  <th class="w-12" :style="{ color: 'var(--text-muted)' }">#</th>
                  <th v-for="col in result.columns" :key="col">{{ col }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, idx) in result.rows" :key="idx">
                  <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ idx + 1 }}</td>
                  <td
                    v-for="col in result.columns"
                    :key="col"
                    class="text-xs whitespace-nowrap max-w-xs truncate"
                    :style="{ fontFamily: 'var(--font-code)' }"
                    :title="formatCell(row[col])"
                  >{{ formatCell(row[col]) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>

    <!-- ═══ 底部状态行 ═══ -->
    <footer
      class="shrink-0 px-4 py-1 flex items-center gap-4 text-[10px]"
      :style="{
        borderTop: '1px solid var(--border)',
        background: 'var(--bg-elevated)',
        fontFamily: 'var(--font-code)',
        color: 'var(--text-muted)',
        letterSpacing: '0.5px',
      }"
    >
      <span class="flex items-center gap-1">
        <span class="w-1.5 h-1.5 rounded-full" :style="assetDotStyle"></span>
        {{ currentAsset ? currentAssetLabel : 'NO ASSET' }}
      </span>
      <span>·</span>
      <span>SQL: {{ sql.length }} chars</span>
      <span>·</span>
      <span>HIST: {{ history.length }}</span>
      <span v-if="result">·</span>
      <span v-if="result" :style="{ color: 'var(--accent-green)' }">{{ result.rows.length }} rows in {{ result.elapsed_ms }}ms</span>
      <span class="ml-auto flex items-center gap-3">
        <span>UTF-8</span>
        <span>·</span>
        <span>SQL</span>
        <span>·</span>
        <span :style="{ color: 'var(--accent-cyan)' }">Ctrl+Enter</span>
      </span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { assetApi, queryApi } from '@/api'

interface QueryResult {
  columns: string[]
  rows: Record<string, any>[]
  affected_rows: number
  elapsed_ms: number
}

interface HistoryItem {
  id: string
  sql: string
  assetId: number
  assetName: string
  elapsedMs: number
  rowCount: number
  status: 'success' | 'failed'
  createdAt: number
}

const HIST_MAX = 50
const TRENDS_MAX = 12

const assets = ref<any[]>([])
const assetId = ref(0)
const currentAsset = ref<any>(null)
const sql = ref('SELECT * FROM users LIMIT 10;')
const executing = ref(false)
const result = ref<QueryResult | null>(null)
const errorMsg = ref('')

// 历史侧栏
const historyCollapsed = ref(false)
const history = ref<HistoryItem[]>([])
const historySearch = ref('')

// 分隔条
const editorHeight = ref(280)
const splitterDragging = ref(false)

// SQL 关键字高亮（霓虹配色：关键字=品红 / 字符串=绿 / 数字=橙 / 注释=灰）
const KEYWORDS = [
  'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'LIKE', 'BETWEEN',
  'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'ON', 'AS', 'GROUP BY', 'ORDER BY',
  'HAVING', 'LIMIT', 'OFFSET', 'DISTINCT', 'UNION', 'ALL', 'INSERT', 'INTO', 'VALUES',
  'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'DROP', 'ALTER', 'INDEX', 'VIEW',
  'IF', 'EXISTS', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'DEFAULT', 'UNIQUE',
  'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'COUNT', 'SUM', 'AVG', 'MAX', 'MIN',
  'ASC', 'DESC', 'TRUE', 'FALSE', 'WITH', 'RETURNING',
]

const highlightedSql = computed(() => {
  let html = escapeHtml(sql.value || '')
  // 占位符避免字符串字面量被关键字替换
  const strings: string[] = []
  html = html.replace(/(&#39;|&quot;)([^]*?)(\1)/g, (m) => {
    strings.push(m)
    return `\u0000${strings.length - 1}\u0000`
  })
  // 注释：灰色斜体
  html = html.replace(/(--[^\n]*)/g, '<span style="color:#5a5a6e;font-style:italic">$1</span>')
  // 数字：橙
  html = html.replace(/\b(\d+(\.\d+)?)\b/g, '<span style="color:#ff6b2d">$1</span>')
  // 关键字：品红加粗
  for (const kw of KEYWORDS) {
    const re = new RegExp(`\\b(${kw})\\b`, 'gi')
    html = html.replace(re, '<span style="color:#ff2d7b;font-weight:600">$1</span>')
  }
  // 还原字符串：霓虹绿
  html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => {
    return `<span style="color:#39ff14">${strings[+i]}</span>`
  })
  // 末尾补换行让 pre 撑满
  return html + '\n'
})

const filteredHistory = computed(() => {
  if (!historySearch.value.trim()) return history.value
  const kw = historySearch.value.toLowerCase()
  return history.value.filter(
    (h) => h.sql.toLowerCase().includes(kw) || h.assetName.toLowerCase().includes(kw),
  )
})

const assetDotStyle = computed(() => {
  const bg = assetId.value ? 'var(--accent-green)' : 'var(--accent-magenta)'
  const glow = assetId.value ? 'var(--glow-green)' : 'var(--glow-magenta)'
  return { background: bg, boxShadow: '0 0 6px ' + glow }
})

const currentAssetLabel = computed(() => {
  if (!currentAsset.value) return 'NO ASSET'
  return currentAsset.value.project_name + '/' + currentAsset.value.db_schema
})

// 耗时趋势条：取最近 TRENDS_MAX 次成功的查询
const trendBars = computed(() => {
  const recent = history.value
    .filter((h) => h.status === 'success')
    .slice(0, TRENDS_MAX)
    .reverse()
  if (recent.length === 0) return []
  const maxMs = Math.max(...recent.map((h) => h.elapsedMs), 10)
  return recent.map((h) => {
    const heightPct = Math.max(8, (h.elapsedMs / maxMs) * 100)
    let color = 'var(--accent-green)'
    if (h.elapsedMs > 500) color = 'var(--accent-magenta)'
    else if (h.elapsedMs > 100) color = 'var(--accent-orange)'
    return { height: heightPct, color, elapsed: h.elapsedMs, asset: h.assetName }
  })
})

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;')
    .replace(/"/g, '&quot;')
}

async function loadAssets() {
  try {
    const res = await assetApi.list()
    assets.value = Array.isArray(res) ? res : (res.data || [])
  } catch (e) {
    console.error('load assets failed', e)
  }
}

function selectAsset(id: number) {
  assetId.value = id
  currentAsset.value = assets.value.find((a) => a.id === id) || null
  result.value = null
  errorMsg.value = ''
}

function onAssetChange() {
  selectAsset(assetId.value)
}

function clearSql() {
  sql.value = ''
  result.value = null
  errorMsg.value = ''
}

function formatSql() {
  let s = sql.value.trim()
  if (!s) return
  s = s.replace(/\s+/g, ' ')
  for (const kw of ['SELECT', 'FROM', 'WHERE', 'GROUP BY', 'ORDER BY', 'LIMIT', 'HAVING']) {
    const re = new RegExp(`\\b${kw}\\b`, 'gi')
    s = s.replace(re, `\n${kw}`)
  }
  s = s.replace(/^\n/, '').replace(/;\s*$/, ';')
  sql.value = s
}

async function execute() {
  if (!assetId.value) {
    errorMsg.value = '请先选择目标资产'
    return
  }
  if (!sql.value.trim()) {
    errorMsg.value = '请输入 SQL 语句'
    return
  }
  executing.value = true
  errorMsg.value = ''
  result.value = null
  const startedAt = Date.now()
  const sqlText = sql.value.trim()
  const assetName = currentAsset.value
    ? `${currentAsset.value.project_name}/${currentAsset.value.db_schema}`
    : `#${assetId.value}`
  let status: 'success' | 'failed' = 'failed'
  let elapsedMs = 0
  let rowCount = 0
  try {
    const res = await queryApi.execute(assetId.value, sqlText, 1000)
    result.value = res
    elapsedMs = res.elapsed_ms || (Date.now() - startedAt)
    rowCount = res.rows?.length || 0
    status = 'success'
  } catch (e: any) {
    elapsedMs = Date.now() - startedAt
    errorMsg.value = e?.response?.data?.detail || e?.message || '执行失败'
  } finally {
    executing.value = false
    pushHistory({
      id: 'q_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      sql: sqlText,
      assetId: assetId.value,
      assetName,
      elapsedMs,
      rowCount,
      status,
      createdAt: startedAt,
    })
  }
}

function pushHistory(item: HistoryItem) {
  history.value.unshift(item)
  if (history.value.length > HIST_MAX) {
    history.value = history.value.slice(0, HIST_MAX)
  }
}

function clearHistory() {
  if (!confirm('确认清空全部查询历史？')) return
  history.value = []
}

function reuseHistory(h: HistoryItem) {
  sql.value = h.sql
  if (h.assetId && h.assetId !== assetId.value) {
    selectAsset(h.assetId)
  }
}

function snippet(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > 56 ? t.slice(0, 56) + '...' : t
}

function elapsedClass(ms: number): string {
  if (ms > 500) return 'slow'
  if (ms > 100) return 'mid'
  return 'fast'
}

function formatRelative(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60_000) return Math.floor(diff / 1000) + 's ago'
  if (diff < 3600_000) return Math.floor(diff / 60_000) + 'm ago'
  if (diff < 86_400_000) return Math.floor(diff / 3600_000) + 'h ago'
  return new Date(ts).toLocaleDateString('zh-CN')
}

function formatCell(v: any): string {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

// ─── 可拖拽分隔条 ───
function onSplitterDown(e: MouseEvent) {
  e.preventDefault()
  splitterDragging.value = true
  const startY = e.clientY
  const startH = editorHeight.value
  const maxH = Math.max(160, window.innerHeight - 160)
  function onMove(ev: MouseEvent) {
    const delta = ev.clientY - startY
    editorHeight.value = Math.max(120, Math.min(startH + delta, maxH))
  }
  function onUp() {
    splitterDragging.value = false
    document.removeEventListener('mousemove', onMove)
    document.removeEventListener('mouseup', onUp)
    document.body.style.userSelect = ''
    document.body.style.cursor = ''
  }
  document.addEventListener('mousemove', onMove)
  document.addEventListener('mouseup', onUp)
  document.body.style.userSelect = 'none'
  document.body.style.cursor = 'row-resize'
}

onMounted(() => {
  loadAssets()
})

onUnmounted(() => {})
</script>

<style scoped>
/* ═══ 资产标签 ═══ */
.asset-tabs::-webkit-scrollbar {
  height: 4px;
}
.asset-tabs::-webkit-scrollbar-thumb {
  background: var(--border-accent);
  border-radius: 2px;
}
.asset-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  font-size: 11px;
  font-family: var(--font-code);
  letter-spacing: 0.5px;
  white-space: nowrap;
  color: var(--text-secondary);
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
  transition: all 0.15s ease;
}
.asset-tab .dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--text-muted);
  transition: all 0.15s ease;
}
.asset-tab .sep {
  color: var(--text-muted);
  margin: 0 1px;
}
.asset-tab .schema {
  color: var(--text-muted);
}
.asset-tab:hover {
  border-color: var(--border-accent);
  color: var(--text-primary);
}
.asset-tab:hover .dot {
  background: var(--accent-cyan);
}
.asset-tab.active {
  color: var(--accent-cyan);
  border-color: var(--accent-cyan);
  background: rgba(0, 240, 255, 0.08);
  box-shadow: 0 0 10px var(--glow-cyan), inset 0 0 8px rgba(0, 240, 255, 0.06);
  text-shadow: 0 0 6px var(--glow-cyan);
}
.asset-tab.active .dot {
  background: var(--accent-cyan);
  box-shadow: 0 0 6px var(--glow-cyan);
}
.asset-tab.active .schema {
  color: var(--accent-cyan);
}

/* ═══ 历史侧栏 ═══ */
.cyber-input-mini {
  background: var(--bg-primary);
  border: 1px solid var(--border);
  color: var(--text-primary);
  font-family: var(--font-code);
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 2px;
  outline: none;
}
.cyber-input-mini:focus {
  border-color: var(--accent-cyan);
  box-shadow: 0 0 8px var(--glow-cyan);
}
.cyber-input-mini::placeholder {
  color: var(--text-muted);
}
.history-list {
  scrollbar-width: thin;
  scrollbar-color: var(--border-accent) transparent;
}
.history-list::-webkit-scrollbar {
  width: 4px;
}
.history-list::-webkit-scrollbar-thumb {
  background: var(--border-accent);
  border-radius: 2px;
}
.history-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 8px 10px;
  margin: 2px 4px;
  border-radius: 3px;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}
.history-item:hover {
  background: var(--bg-hover);
  border-color: var(--border-accent);
}
.history-item .status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}
.history-item .status-dot.success {
  background: var(--accent-green);
  box-shadow: 0 0 4px var(--glow-green);
}
.history-item .status-dot.failed {
  background: var(--accent-magenta);
  box-shadow: 0 0 4px var(--glow-magenta);
}
.history-item .time {
  font-family: var(--font-code);
  font-size: 9px;
  color: var(--text-muted);
  letter-spacing: 0.5px;
}
.history-item .elapsed {
  font-family: var(--font-code);
  font-size: 9px;
  letter-spacing: 0.5px;
}
.history-item .elapsed.fast {
  color: var(--accent-green);
}
.history-item .elapsed.mid {
  color: var(--accent-orange);
}
.history-item .elapsed.slow {
  color: var(--accent-magenta);
}
.history-item .sql-snippet {
  font-family: var(--font-code);
  font-size: 11px;
  color: var(--text-secondary);
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.history-item .asset-line {
  font-family: var(--font-code);
  font-size: 9px;
  color: var(--text-muted);
  margin-top: 2px;
  letter-spacing: 0.5px;
}

/* ═══ 编辑器标题栏 ═══ */
.traffic-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  opacity: 0.7;
}
.editor-mini-btn {
  font-size: 10px;
  font-family: var(--font-code);
  letter-spacing: 1px;
  color: var(--text-muted);
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: 2px;
  background: transparent;
  cursor: pointer;
  transition: all 0.15s ease;
}
.editor-mini-btn:hover {
  color: var(--accent-cyan);
  border-color: var(--border-accent);
}
.run-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  font-family: var(--font-heading);
  letter-spacing: 1.5px;
  color: var(--bg-primary);
  padding: 4px 12px;
  border: 1px solid var(--accent-green);
  border-radius: 2px;
  background: var(--accent-green);
  box-shadow: 0 0 12px var(--glow-green), inset 0 0 8px rgba(0, 0, 0, 0.2);
  cursor: pointer;
  transition: all 0.15s ease;
  margin-left: 4px;
}
.run-btn:hover:not(:disabled) {
  box-shadow: 0 0 18px var(--glow-green), inset 0 0 8px rgba(0, 0, 0, 0.2);
  transform: translateY(-1px);
}
.run-btn:disabled {
  background: var(--bg-elevated);
  color: var(--text-muted);
  border-color: var(--border);
  box-shadow: none;
  cursor: not-allowed;
}
.run-btn .run-icon {
  font-size: 9px;
}
.run-btn .kbd {
  font-size: 9px;
  opacity: 0.7;
  border-left: 1px solid rgba(0, 0, 0, 0.3);
  padding-left: 6px;
}

/* ═══ 分隔条 ═══ */
.splitter {
  height: 6px;
  cursor: row-resize;
  background: var(--bg-elevated);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  position: relative;
  flex-shrink: 0;
  transition: background 0.15s ease;
}
.splitter:hover,
.splitter.active {
  background: rgba(0, 240, 255, 0.1);
  box-shadow: 0 0 8px var(--glow-cyan);
}
.splitter-grip {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 40px;
  height: 2px;
  background: var(--text-muted);
  border-radius: 1px;
  transition: background 0.15s ease;
}
.splitter:hover .splitter-grip,
.splitter.active .splitter-grip {
  background: var(--accent-cyan);
  box-shadow: 0 0 6px var(--glow-cyan);
}

/* ═══ 结果表 sticky ═══ */
.sticky-head th {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--bg-elevated) !important;
}

/* ═══ 耗时趋势条 ═══ */
.trend-chart {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 16px;
  width: 84px;
  padding: 0 4px;
  border-left: 1px solid var(--border);
}
.trend-bar {
  flex: 1;
  min-width: 3px;
  border-radius: 1px 1px 0 0;
  transition: height 0.2s ease;
}

/* ═══ loading 光标 ═══ */
.loading-cursor {
  color: var(--accent-cyan);
  animation: blink 1s steps(2) infinite;
}
@keyframes blink {
  0%, 50% { opacity: 1; }
  51%, 100% { opacity: 0; }
}

/* ═══ 移除编辑器默认边距 ═══ */
.sql-ide :deep(.cyber-table) {
  margin: 0;
}
</style>
