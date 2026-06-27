<template>
  <div class="p-6">
    <h2 class="text-xl font-semibold mb-1">SQL 终端</h2>
    <p class="text-gray-600 text-sm mb-4">
      仅允许 SELECT 查询。DROP/TRUNCATE/ALTER/DELETE/INSERT/UPDATE 将被拦截。
    </p>

    <!-- 资产选择器 -->
    <div class="bg-white rounded-lg shadow p-4 mb-4">
      <div class="flex items-center gap-3">
        <label class="text-sm text-gray-600 whitespace-nowrap">目标资产</label>
        <select
          v-model="assetId"
          @change="onAssetChange"
          class="px-3 py-1.5 border rounded text-sm bg-white flex-1 max-w-md"
        >
          <option :value="0" disabled>请选择资产</option>
          <option v-for="a in assets" :key="a.id" :value="a.id">
            {{ a.project_name }} / {{ a.db_schema }} ({{ a.db_host }}:{{ a.db_port }})
          </option>
        </select>
        <span v-if="currentAsset" class="text-xs text-gray-400">
          {{ currentAsset.db_kind }}
        </span>
      </div>
    </div>

    <!-- SQL 编辑器 -->
    <div class="bg-white rounded-lg shadow mb-4 overflow-hidden">
      <div class="px-4 py-2 border-b bg-gray-50 flex items-center justify-between">
        <span class="text-sm font-medium">SQL 编辑器</span>
        <div class="flex gap-2">
          <button
            @click="formatSql"
            class="px-2 py-1 text-xs border rounded hover:bg-gray-100"
            title="简单格式化"
          >
            格式化
          </button>
          <button
            @click="clearSql"
            class="px-2 py-1 text-xs border rounded hover:bg-gray-100"
          >
            清空
          </button>
        </div>
      </div>
      <div class="relative font-mono text-sm" style="height: 220px">
        <!-- 高亮预览层 -->
        <pre
          class="absolute inset-0 p-3 overflow-auto pointer-events-none whitespace-pre-wrap break-all"
          aria-hidden="true"
          v-html="highlightedSql"
        ></pre>
        <!-- 真实输入层 -->
        <textarea
          v-model="sql"
          @keydown.ctrl.enter="execute"
          @keydown.meta.enter="execute"
          spellcheck="false"
          class="absolute inset-0 p-3 w-full h-full bg-transparent text-transparent caret-blue-600 resize-none outline-none whitespace-pre-wrap break-all"
          placeholder="-- 输入 SELECT 语句，Ctrl+Enter 执行&#10;SELECT * FROM users LIMIT 10;"
        ></textarea>
      </div>
      <div class="px-4 py-2 border-t bg-gray-50 flex items-center justify-between">
        <span class="text-xs text-gray-400">Ctrl+Enter 执行</span>
        <button
          @click="execute"
          :disabled="executing || !assetId || !sql.trim()"
          class="px-4 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
        >
          {{ executing ? '执行中...' : '执行' }}
        </button>
      </div>
    </div>

    <!-- 错误提示 -->
    <div v-if="errorMsg" class="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded mb-4 text-sm">
      <div class="font-medium mb-1">查询失败</div>
      <div class="font-mono text-xs whitespace-pre-wrap">{{ errorMsg }}</div>
    </div>

    <!-- 结果区 -->
    <div v-if="result || executing" class="bg-white rounded-lg shadow overflow-hidden">
      <div class="px-4 py-2 border-b bg-gray-50 flex items-center justify-between text-sm">
        <div class="flex items-center gap-4">
          <span class="font-medium">结果</span>
          <span v-if="result" class="text-gray-500">
            {{ result.rows.length }} 行 · 耗时 {{ result.elapsed_ms }}ms
          </span>
        </div>
        <span v-if="result" class="text-xs text-gray-400">
          影响行数: {{ result.affected_rows }}
        </span>
      </div>

      <div v-if="executing" class="py-12 text-center text-gray-400">
        查询执行中...
      </div>
      <div v-else-if="result.rows.length === 0" class="py-12 text-center text-gray-400">
        查询成功，无数据返回
      </div>
      <div v-else class="overflow-x-auto max-h-[480px] overflow-y-auto">
        <table class="w-full text-sm">
          <thead class="bg-gray-100 text-gray-600 sticky top-0">
            <tr>
              <th class="p-2 text-left text-xs text-gray-400 w-12">#</th>
              <th v-for="col in result.columns" :key="col" class="p-2 text-left font-medium">
                {{ col }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, idx) in result.rows" :key="idx" class="border-t hover:bg-blue-50">
              <td class="p-2 text-gray-400 text-xs">{{ idx + 1 }}</td>
              <td
                v-for="col in result.columns"
                :key="col"
                class="p-2 font-mono text-xs whitespace-nowrap max-w-xs truncate"
                :title="formatCell(row[col])"
              >
                {{ formatCell(row[col]) }}
              </td>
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

// SQL 关键字高亮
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
  // 注释
  html = html.replace(/(--[^\n]*)/g, '<span class="text-gray-400 italic">$1</span>')
  // 数字
  html = html.replace(/\b(\d+(\.\d+)?)\b/g, '<span class="text-orange-600">$1</span>')
  // 关键字
  for (const kw of KEYWORDS) {
    const re = new RegExp(`\\b(${kw})\\b`, 'gi')
    html = html.replace(re, '<span class="text-purple-600 font-semibold">$1</span>')
  }
  // 还原字符串
  html = html.replace(/\u0000(\d+)\u0000/g, (_, i) => {
    return `<span class="text-green-600">${strings[+i]}</span>`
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
