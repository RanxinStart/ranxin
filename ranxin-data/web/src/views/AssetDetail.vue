<template>
  <div class="h-full flex flex-col">
    <!-- 顶部资产信息 -->
    <div class="px-6 py-4 border-b bg-white">
      <div class="flex items-center justify-between">
        <div>
          <RouterLink to="/asset-center" class="text-xs text-gray-500 hover:text-blue-600">
            ← 返回资产中心
          </RouterLink>
          <h2 class="text-xl font-semibold mt-1">
            {{ asset?.project_name || '加载中' }}
            <span class="text-gray-400 text-base font-normal">/ {{ asset?.db_schema }}</span>
          </h2>
          <p class="text-xs text-gray-500 mt-1 font-mono">
            {{ asset?.db_host }}:{{ asset?.db_port }} · {{ asset?.db_user }} · {{ asset?.db_kind }}
          </p>
        </div>
        <button
          @click="loadTables"
          class="px-3 py-1.5 border border-gray-300 rounded text-sm hover:bg-gray-50"
        >
          刷新表列表
        </button>
      </div>
    </div>

    <div class="flex-1 flex overflow-hidden">
      <!-- 左侧：表树导航 -->
      <aside class="w-64 border-r bg-white flex flex-col">
        <div class="p-3 border-b">
          <input
            v-model="tableFilter"
            type="text"
            placeholder="搜索表名..."
            class="w-full px-3 py-1.5 border rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div class="flex-1 overflow-y-auto">
          <div v-if="tablesLoading" class="py-8 text-center text-gray-400 text-sm">加载中...</div>
          <div v-else-if="filteredTables.length === 0" class="py-8 text-center text-gray-400 text-sm">
            暂无表
          </div>
          <ul v-else class="text-sm">
            <li
              v-for="t in filteredTables"
              :key="t.name"
              @click="selectTable(t.name)"
              :class="[
                'px-3 py-2 cursor-pointer border-b border-gray-50 flex items-center justify-between',
                t.name === currentTable ? 'bg-blue-50 text-blue-700' : 'hover:bg-gray-50',
              ]"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-gray-400">▦</span>
                <span class="font-mono truncate">{{ t.name }}</span>
              </div>
              <span v-if="t.row_count != null" class="text-xs text-gray-400 ml-2 shrink-0">
                {{ formatCount(t.row_count) }}
              </span>
            </li>
          </ul>
        </div>
        <div class="px-3 py-2 border-t text-xs text-gray-400">
          共 {{ tables.length }} 张表
        </div>
      </aside>

      <!-- 右侧：字段结构 + 数据浏览 -->
      <main class="flex-1 flex flex-col overflow-hidden">
        <div v-if="!currentTable" class="flex-1 flex items-center justify-center text-gray-400">
          <div class="text-center">
            <div class="text-4xl mb-2">📊</div>
            <p>从左侧选择一张表查看字段结构与数据</p>
          </div>
        </div>

        <template v-else>
          <!-- 标签栏 -->
          <div class="border-b bg-white px-6 flex items-center justify-between">
            <div class="flex">
              <button
                @click="tab = 'schema'"
                :class="[
                  'px-4 py-3 text-sm border-b-2 -mb-px',
                  tab === 'schema' ? 'border-blue-600 text-blue-600 font-medium' : 'border-transparent text-gray-600 hover:text-gray-900',
                ]"
              >
                字段结构
              </button>
              <button
                @click="tab = 'data'"
                :class="[
                  'px-4 py-3 text-sm border-b-2 -mb-px',
                  tab === 'data' ? 'border-blue-600 text-blue-600 font-medium' : 'border-transparent text-gray-600 hover:text-gray-900',
                ]"
              >
                数据浏览
                <span v-if="dataTotal != null" class="text-xs text-gray-400 ml-1">
                  ({{ formatCount(dataTotal) }})
                </span>
              </button>
            </div>
            <div class="text-xs text-gray-500 font-mono">{{ currentTable }}</div>
          </div>

          <!-- 字段结构 -->
          <div v-show="tab === 'schema'" class="flex-1 overflow-auto p-6 bg-gray-50">
            <div v-if="schemaLoading" class="text-center text-gray-400 py-8">加载中...</div>
            <div v-else-if="columns.length === 0" class="text-center text-gray-400 py-8">
              无字段信息
            </div>
            <div v-else class="bg-white rounded-lg shadow overflow-hidden">
              <table class="w-full text-sm">
                <thead class="bg-gray-50 text-gray-600">
                  <tr>
                    <th class="text-left p-3 w-12">#</th>
                    <th class="text-left p-3">字段名</th>
                    <th class="text-left p-3">类型</th>
                    <th class="text-left p-3 w-24">可空</th>
                    <th class="text-left p-3">默认值</th>
                    <th class="text-left p-3">注释</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(c, i) in columns"
                    :key="c.name"
                    class="border-t hover:bg-gray-50"
                  >
                    <td class="p-3 text-gray-400">{{ i + 1 }}</td>
                    <td class="p-3 font-mono font-medium">
                      {{ c.name }}
                      <span v-if="!c.is_nullable" class="text-red-500 ml-1" title="非空">*</span>
                    </td>
                    <td class="p-3 font-mono text-blue-700 text-xs">{{ c.data_type }}</td>
                    <td class="p-3">
                      <span
                        :class="[
                          'px-1.5 py-0.5 rounded text-xs',
                          c.is_nullable ? 'bg-gray-100 text-gray-500' : 'bg-red-50 text-red-600',
                        ]"
                      >
                        {{ c.is_nullable ? 'YES' : 'NO' }}
                      </span>
                    </td>
                    <td class="p-3 font-mono text-xs text-gray-500">{{ c.default || '-' }}</td>
                    <td class="p-3 text-gray-600 text-xs">{{ c.comment || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 数据浏览 -->
          <div v-show="tab === 'data'" class="flex-1 flex flex-col overflow-hidden bg-gray-50">
            <!-- 数据工具栏 -->
            <div class="px-6 py-2 bg-white border-b flex items-center justify-between text-sm">
              <div class="flex items-center gap-3">
                <span class="text-gray-500">
                  第 {{ dataPage }} 页 / 共 {{ totalPages }} 页 · 总计 {{ formatCount(dataTotal || 0) }} 行
                </span>
              </div>
              <div class="flex items-center gap-2">
                <label class="text-xs text-gray-500">每页</label>
                <select
                  v-model.number="dataPageSize"
                  @change="resetAndLoadData"
                  class="border rounded px-2 py-1 text-xs"
                >
                  <option :value="20">20</option>
                  <option :value="50">50</option>
                  <option :value="100">100</option>
                </select>
                <button
                  @click="prevPage"
                  :disabled="dataPage <= 1"
                  class="px-2 py-1 border rounded text-xs disabled:opacity-40 hover:bg-gray-50"
                >
                  上一页
                </button>
                <input
                  v-model.number="pageInput"
                  @keyup.enter="gotoPage"
                  type="number"
                  min="1"
                  :max="totalPages"
                  class="w-14 border rounded px-2 py-1 text-xs text-center"
                />
                <button
                  @click="nextPage"
                  :disabled="dataPage >= totalPages"
                  class="px-2 py-1 border rounded text-xs disabled:opacity-40 hover:bg-gray-50"
                >
                  下一页
                </button>
                <button
                  @click="loadData"
                  class="px-2 py-1 border rounded text-xs hover:bg-gray-50"
                >
                  刷新
                </button>
              </div>
            </div>

            <!-- 数据表格 -->
            <div class="flex-1 overflow-auto">
              <div v-if="dataLoading" class="text-center text-gray-400 py-12">加载中...</div>
              <div v-else-if="dataError" class="text-center text-red-600 py-12 text-sm">
                {{ dataError }}
              </div>
              <div v-else-if="dataRows.length === 0" class="text-center text-gray-400 py-12">
                表中无数据
              </div>
              <table v-else class="w-full text-sm">
                <thead class="bg-white text-gray-600 sticky top-0">
                  <tr>
                    <th
                      v-for="col in dataColumns"
                      :key="col"
                      @click="toggleSort(col)"
                      class="text-left p-3 border-b cursor-pointer hover:bg-gray-50 whitespace-nowrap select-none"
                    >
                      <div class="flex items-center gap-1">
                        <span class="font-mono">{{ col }}</span>
                        <span class="text-xs">
                          <span v-if="orderBy === col" :class="orderDir === 'ASC' ? 'text-blue-600' : 'text-blue-600'">
                            {{ orderDir === 'ASC' ? '▲' : '▼' }}
                          </span>
                          <span v-else class="text-gray-300">↕</span>
                        </span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(row, i) in dataRows"
                    :key="i"
                    class="border-t hover:bg-blue-50/30"
                  >
                    <td
                      v-for="col in dataColumns"
                      :key="col"
                      class="p-3 font-mono text-xs whitespace-nowrap max-w-xs truncate"
                      :title="String(row[col] ?? '')"
                    >
                      <span v-if="row[col] === null" class="text-gray-300 italic">NULL</span>
                      <span v-else>{{ formatCell(row[col]) }}</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { assetApi } from '@/api'

const route = useRoute()
const assetId = computed(() => Number(route.params.id))

// 资产信息
const asset = ref<any>(null)

// 表树
const tables = ref<any[]>([])
const tablesLoading = ref(false)
const tableFilter = ref('')
const currentTable = ref('')

// 字段结构
const columns = ref<any[]>([])
const schemaLoading = ref(false)

// 数据浏览
const tab = ref<'schema' | 'data'>('schema')
const dataColumns = ref<string[]>([])
const dataRows = ref<any[]>([])
const dataTotal = ref<number | null>(null)
const dataPage = ref(1)
const dataPageSize = ref(20)
const dataLoading = ref(false)
const dataError = ref('')
const orderBy = ref('')
const orderDir = ref<'ASC' | 'DESC'>('ASC')
const pageInput = ref(1)

const filteredTables = computed(() => {
  const kw = tableFilter.value.trim().toLowerCase()
  if (!kw) return tables.value
  return tables.value.filter((t) => t.name.toLowerCase().includes(kw))
})

const totalPages = computed(() => {
  if (dataTotal.value == null || dataTotal.value === 0) return 1
  return Math.ceil(dataTotal.value / dataPageSize.value)
})

function formatCount(n: number): string {
  if (n == null) return '-'
  if (n < 1000) return String(n)
  if (n < 1000000) return (n / 1000).toFixed(1) + 'K'
  return (n / 1000000).toFixed(1) + 'M'
}

function formatCell(v: any): string {
  if (v == null) return ''
  if (typeof v === 'object') return JSON.stringify(v)
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  return String(v)
}

async function loadAsset() {
  try {
    const res = await assetApi.get(assetId.value)
    asset.value = res.data
  } catch (e) {
    console.error('load asset failed', e)
  }
}

async function loadTables() {
  tablesLoading.value = true
  try {
    const res = await assetApi.tables(assetId.value)
    tables.value = res.data
  } catch (e: any) {
    console.error('load tables failed', e)
    tables.value = []
  } finally {
    tablesLoading.value = false
  }
}

async function selectTable(name: string) {
  if (currentTable.value === name) return
  currentTable.value = name
  tab.value = 'schema'
  orderBy.value = ''
  orderDir.value = 'ASC'
  dataPage.value = 1
  pageInput.value = 1
  dataRows.value = []
  dataColumns.value = []
  dataTotal.value = null
  await loadSchema()
}

async function loadSchema() {
  if (!currentTable.value) return
  schemaLoading.value = true
  try {
    const res = await assetApi.tableSchema(assetId.value, currentTable.value)
    columns.value = res.data
  } catch (e: any) {
    columns.value = []
    console.error('load schema failed', e)
  } finally {
    schemaLoading.value = false
  }
}

async function loadData() {
  if (!currentTable.value) return
  dataLoading.value = true
  dataError.value = ''
  try {
    const params: any = {
      page: dataPage.value,
      page_size: dataPageSize.value,
    }
    if (orderBy.value) {
      params.order_by = orderBy.value
      params.order_dir = orderDir.value
    }
    const res = await assetApi.tableData(assetId.value, currentTable.value, params)
    const data = res.data
    dataColumns.value = data.columns || []
    dataRows.value = data.rows || []
    dataTotal.value = data.total ?? 0
    pageInput.value = dataPage.value
  } catch (e: any) {
    dataError.value = e?.response?.data?.detail || e?.message || '加载失败'
    dataRows.value = []
    dataColumns.value = []
    dataTotal.value = 0
  } finally {
    dataLoading.value = false
  }
}

function toggleSort(col: string) {
  if (orderBy.value === col) {
    if (orderDir.value === 'ASC') {
      orderDir.value = 'DESC'
    } else {
      // 取消排序
      orderBy.value = ''
      orderDir.value = 'ASC'
    }
  } else {
    orderBy.value = col
    orderDir.value = 'ASC'
  }
  dataPage.value = 1
  loadData()
}

function resetAndLoadData() {
  dataPage.value = 1
  loadData()
}

function prevPage() {
  if (dataPage.value > 1) {
    dataPage.value--
    loadData()
  }
}

function nextPage() {
  if (dataPage.value < totalPages.value) {
    dataPage.value++
    loadData()
  }
}

function gotoPage() {
  const p = Math.max(1, Math.min(totalPages.value, pageInput.value || 1))
  if (p !== dataPage.value) {
    dataPage.value = p
    loadData()
  } else {
    pageInput.value = p
  }
}

// 切换到数据标签时按需加载
watch(tab, (v) => {
  if (v === 'data' && currentTable.value && dataRows.value.length === 0 && dataTotal.value === null) {
    loadData()
  }
})

onMounted(async () => {
  await loadAsset()
  await loadTables()
  // 自动选中第一张表
  if (tables.value.length > 0) {
    await selectTable(tables.value[0].name)
  }
})
</script>
