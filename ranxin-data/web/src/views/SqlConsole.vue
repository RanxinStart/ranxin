<template>
  <div class="p-6 animate-fadeInUp">
    <h2
      class="text-xl cyber-heading-prefix"
      :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
    >SQL 终端</h2>
    <p class="text-xs mt-2 mb-4" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
      <span :style="{ color: 'var(--accent-magenta)' }">⚠</span>
      仅允许 SELECT 查询。DROP/TRUNCATE/ALTER/DELETE/INSERT/UPDATE 将被拦截。
    </p>

    <!-- 资产选择器 -->
    <div class="cyber-card p-4 mb-4">
      <div class="flex items-center gap-3">
        <label class="text-xs whitespace-nowrap" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)', letterSpacing: '1px' }">
          ❯ 目标资产
        </label>
        <select
          v-model="assetId"
          @change="onAssetChange"
          class="cyber-input flex-1 max-w-md"
        >
          <option :value="0" disabled>请选择资产</option>
          <option v-for="a in assets" :key="a.id" :value="a.id">
            {{ a.project_name }} / {{ a.db_schema }} ({{ a.db_host }}:{{ a.db_port }})
          </option>
        </select>
        <span v-if="currentAsset" class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          [{{ currentAsset.db_kind }}]
        </span>
      </div>
    </div>

    <!-- SQL 编辑器 -->
    <div class="cyber-card cyber-corners overflow-hidden mb-4">
      <div
        class="px-4 py-2 flex items-center justify-between"
        :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
      >
        <span
          class="text-xs"
          :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
        >▌ SQL EDITOR</span>
        <div class="flex gap-2">
          <button @click="formatSql" class="cyber-btn cyber-btn-ghost" title="简单格式化">格式化</button>
          <button @click="clearSql" class="cyber-btn cyber-btn-ghost">清空</button>
        </div>
      </div>
      <div class="relative" :style="{ height: '220px', background: 'var(--bg-primary)' }">
        <!-- 高亮预览层 -->
        <pre
          class="absolute inset-0 p-3 overflow-auto pointer-events-none whitespace-pre-wrap break-all text-sm"
          :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-primary)', lineHeight: '1.6' }"
          aria-hidden="true"
          v-html="highlightedSql"
        ></pre>
        <!-- 真实输入层 -->
        <textarea
          v-model="sql"
          @keydown.ctrl.enter="execute"
          @keydown.meta.enter="execute"
          spellcheck="false"
          class="absolute inset-0 p-3 w-full h-full resize-none outline-none whitespace-pre-wrap break-all text-sm"
          :style="{
            background: 'transparent',
            color: 'transparent',
            caretColor: 'var(--accent-cyan)',
            fontFamily: 'var(--font-code)',
            lineHeight: '1.6',
          }"
          placeholder="-- 输入 SELECT 语句，Ctrl+Enter 执行&#10;SELECT * FROM users LIMIT 10;"
        ></textarea>
      </div>
      <div
        class="px-4 py-2 flex items-center justify-between"
        :style="{ borderTop: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
      >
        <span class="text-[11px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          // Ctrl+Enter 执行
        </span>
        <button
          @click="execute"
          :disabled="executing || !assetId || !sql.trim()"
          class="cyber-btn cyber-btn-primary"
        >
          {{ executing ? '执行中...' : '▶ 执行' }}
        </button>
      </div>
    </div>

    <!-- 错误提示 -->
    <div
      v-if="errorMsg"
      class="px-4 py-3 rounded mb-4"
      :style="{
        background: 'rgba(255, 45, 123, 0.08)',
        border: '1px solid rgba(255, 45, 123, 0.4)',
        boxShadow: '0 0 12px var(--glow-magenta)',
      }"
    >
      <div class="text-sm font-medium mb-1" :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-heading)', letterSpacing: '1px' }">
        ⚠ 查询失败
      </div>
      <pre class="text-xs whitespace-pre-wrap" :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }">{{ errorMsg }}</pre>
    </div>

    <!-- 结果区 -->
    <div v-if="result || executing" class="cyber-card overflow-hidden">
      <div
        class="px-4 py-2 flex items-center justify-between text-sm"
        :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-elevated)' }"
      >
        <div class="flex items-center gap-4">
          <span :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }">▌ RESULT</span>
          <span v-if="result" class="text-xs" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
            {{ result.rows.length }} 行 · 耗时 <span :style="{ color: 'var(--accent-green)' }">{{ result.elapsed_ms }}ms</span>
          </span>
        </div>
        <span v-if="result" class="text-[11px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
          影响行数: {{ result.affected_rows }}
        </span>
      </div>

      <div
        v-if="executing"
        class="py-12 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <span :style="{ color: 'var(--accent-cyan)' }">❯</span> 查询执行中...
      </div>
      <div
        v-else-if="result.rows.length === 0"
        class="py-12 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >// 查询成功，无数据返回</div>
      <div v-else class="overflow-x-auto max-h-[480px] overflow-y-auto">
        <table class="cyber-table">
          <thead>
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
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { assetApi, queryApi } from '@/api'

interface QueryResult {
  columns: string[]
  rows: Record<string, any>[]
  affected_rows: number
  elapsed_ms: number
}

const assets = ref<any[]>([])
const assetId = ref(0)
const currentAsset = ref<any>(null)
const sql = ref('SELECT * FROM users LIMIT 10;')
const executing = ref(false)
const result = ref<QueryResult | null>(null)
const errorMsg = ref('')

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
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  }
}

function onAssetChange() {
  currentAsset.value = assets.value.find((a) => a.id === assetId.value) || null
  result.value = null
  errorMsg.value = ''
}

function clearSql() {
  sql.value = ''
  result.value = null
  errorMsg.value = ''
}

function formatSql() {
  // 简单格式化：关键字大写 + 换行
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
  try {
    const res = await queryApi.execute(assetId.value, sql.value.trim(), 1000)
    result.value = res.data
  } catch (e: any) {
    errorMsg.value = e?.response?.data?.detail || e?.message || '执行失败'
  } finally {
    executing.value = false
  }
}

function formatCell(v: any): string {
  if (v === null || v === undefined) return 'NULL'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

onMounted(() => {
  loadAssets()
})
</script>
