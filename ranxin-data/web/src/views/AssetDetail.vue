<template>
  <div class="h-full flex flex-col">
    <!-- 顶部资产信息 -->
    <div
      class="px-6 py-4"
      :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }"
    >
      <div class="flex items-center justify-between">
        <div>
          <RouterLink
            to="/asset-center"
            class="text-xs"
            :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
          >
            ← 返回资产中心
          </RouterLink>
          <h2
            class="text-xl mt-1"
            :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
          >
            {{ asset?.project_name || '加载中' }}
            <span :style="{ color: 'var(--text-muted)', fontSize: '14px', fontFamily: 'var(--font-code)' }">
              / {{ asset?.db_schema }}
            </span>
          </h2>
          <p
            class="text-xs mt-1"
            :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }"
          >
            <span :style="{ color: 'var(--accent-cyan)' }">❯</span>
            {{ asset?.db_host }}:{{ asset?.db_port }} · {{ asset?.db_user }} · {{ asset?.db_kind }}
          </p>
        </div>
        <button @click="loadTables" class="cyber-btn cyber-btn-ghost">↻ 刷新表列表</button>
      </div>
    </div>

    <div class="flex-1 flex overflow-hidden">
      <!-- 左侧：表树 -->
      <aside
        class="w-64 flex flex-col shrink-0"
        :style="{ background: 'var(--bg-surface)', borderRight: '1px solid var(--border)' }"
      >
        <div class="p-3" :style="{ borderBottom: '1px solid var(--border)' }">
          <input
            v-model="tableFilter"
            type="text"
            placeholder="搜索表名..."
            class="cyber-input"
          />
        </div>
        <div class="flex-1 overflow-y-auto">
          <div
            v-if="tablesLoading"
            class="py-8 text-center text-xs"
            :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
          >
            <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING...
          </div>
          <div
            v-else-if="filteredTables.length === 0"
            class="py-8 text-center text-xs"
            :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
          >// 暂无表</div>
          <ul v-else>
            <li
              v-for="t in filteredTables"
              :key="t.name"
              @click="selectTable(t.name)"
              :class="['table-tree-item', t.name === currentTable ? 'active' : '']"
            >
              <div class="flex items-center gap-2 min-w-0">
                <span :style="{ color: 'var(--accent-cyan)' }">▦</span>
                <span class="truncate" :style="{ fontFamily: 'var(--font-code)' }">{{ t.name }}</span>
              </div>
              <span
                v-if="t.row_count != null"
                class="text-[10px] ml-2 shrink-0"
                :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
              >
                {{ formatCount(t.row_count) }}
              </span>
            </li>
          </ul>
        </div>
        <div
          class="px-3 py-2 text-[10px]"
          :style="{
            borderTop: '1px solid var(--border)',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-code)',
            letterSpacing: '1px',
          }"
        >
          // 共 {{ tables.length }} 张表
        </div>
      </aside>

      <!-- 右侧：字段结构 + 数据浏览 -->
      <main class="flex-1 flex flex-col overflow-hidden">
        <div
          v-if="!currentTable"
          class="flex-1 flex items-center justify-center"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
        >
          <div class="text-center">
            <div :style="{ color: 'var(--accent-cyan)', fontSize: '40px', textShadow: '0 0 12px var(--glow-cyan)' }">◈</div>
            <p class="mt-3 text-sm">// 从左侧选择一张表查看字段结构与数据</p>
          </div>
        </div>

        <template v-else>
          <!-- 标签栏 -->
          <div
            class="px-6 flex items-center justify-between"
            :style="{ borderBottom: '1px solid var(--border)', background: 'var(--bg-surface)' }"
          >
            <div class="flex">
              <button
                @click="tab = 'schema'"
                :class="['tab-btn', tab === 'schema' ? 'active' : '']"
              >字段结构</button>
              <button
                @click="tab = 'data'"
                :class="['tab-btn', tab === 'data' ? 'active' : '']"
              >
                数据浏览
                <span v-if="dataTotal != null" class="text-[10px] ml-1" :style="{ color: 'var(--text-muted)' }">
                  ({{ formatCount(dataTotal) }})
                </span>
              </button>
            </div>
            <div
              class="text-xs"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >
              ❯ {{ currentTable }}
            </div>
          </div>

          <!-- 字段结构 -->
          <div v-show="tab === 'schema'" class="flex-1 overflow-auto p-6">
            <div
              v-if="schemaLoading"
              class="text-center py-8 text-sm"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >
              <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING...
            </div>
            <div
              v-else-if="columns.length === 0"
              class="text-center py-8 text-sm"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >// 无字段信息</div>
            <div v-else class="cyber-card overflow-hidden">
              <table class="cyber-table">
                <thead>
                  <tr>
                    <th class="w-12">#</th>
                    <th>字段名</th>
                    <th>类型</th>
                    <th class="w-24">可空</th>
                    <th>默认值</th>
                    <th>注释</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(c, i) in columns" :key="c.name">
                    <td class="text-xs" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">{{ i + 1 }}</td>
                    <td :style="{ fontFamily: 'var(--font-code)', fontWeight: 600 }">
                      {{ c.name }}
                      <span
                        v-if="!c.is_nullable"
                        class="ml-1"
                        :style="{ color: 'var(--accent-magenta)' }"
                        title="非空"
                      >*</span>
                    </td>
                    <td class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--accent-cyan)' }">{{ c.data_type }}</td>
                    <td>
                      <span
                        :class="['cyber-tag', c.is_nullable ? 'cyber-tag-muted' : 'cyber-tag-magenta']"
                      >{{ c.is_nullable ? 'YES' : 'NO' }}</span>
                    </td>
                    <td class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">{{ c.default || '-' }}</td>
                    <td class="text-xs" :style="{ color: 'var(--text-secondary)' }">{{ c.comment || '-' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- 数据浏览 -->
          <div v-show="tab === 'data'" class="flex-1 flex flex-col overflow-hidden">
            <!-- 数据工具栏 -->
            <div
              class="px-6 py-2 flex items-center justify-between text-sm"
              :style="{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border)' }"
            >
              <div class="flex items-center gap-3">
                <span class="text-xs" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
                  第 <span :style="{ color: 'var(--accent-cyan)' }">{{ dataPage }}</span> 页 / 共 {{ totalPages }} 页 · 总计 {{ formatCount(dataTotal || 0) }} 行
                </span>
              </div>
              <div class="flex items-center gap-2">
                <label class="text-[11px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">每页</label>
                <select
                  v-model.number="dataPageSize"
                  @change="resetAndLoadData"
                  class="cyber-input"
                  style="width: 64px; padding: 4px 8px"
                >
                  <option :value="20">20</option>
                  <option :value="50">50</option>
                  <option :value="100">100</option>
                </select>
                <button @click="prevPage" :disabled="dataPage <= 1" class="cyber-btn cyber-btn-ghost" style="padding: 4px 10px">‹</button>
                <input
                  v-model.number="pageInput"
                  @keyup.enter="gotoPage"
                  type="number"
                  min="1"
                  :max="totalPages"
                  class="cyber-input"
                  style="width: 56px; padding: 4px 8px; text-align: center"
                />
                <button @click="nextPage" :disabled="dataPage >= totalPages" class="cyber-btn cyber-btn-ghost" style="padding: 4px 10px">›</button>
                <button @click="loadData" class="cyber-btn cyber-btn-ghost">↻</button>
              </div>
            </div>

            <!-- 数据表格 -->
            <div class="flex-1 overflow-auto">
              <div
                v-if="dataLoading"
                class="text-center py-12 text-sm"
                :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
              >
                <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING DATA...
              </div>
              <div
                v-else-if="dataError"
                class="text-center py-12 text-sm"
                :style="{ color: 'var(--accent-magenta)', fontFamily: 'var(--font-code)' }"
              >⚠ {{ dataError }}</div>
              <div
                v-else-if="dataRows.length === 0"
                class="text-center py-12 text-sm"
                :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
              >// 表中无数据</div>
              <table v-else class="cyber-table">
                <thead>
                  <tr>
                    <th
                      v-for="col in dataColumns"
                      :key="col"
                      @click="toggleSort(col)"
                      class="select-none whitespace-nowrap"
                    >
                      <div class="flex items-center gap-1">
                        <span>{{ col }}</span>
                        <span class="text-[10px]">
                          <span
                            v-if="orderBy === col"
                            :style="{ color: 'var(--accent-cyan)' }"
                          >{{ orderDir === 'ASC' ? '▲' : '▼' }}</span>
                          <span v-else :style="{ color: 'var(--text-muted)' }">↕</span>
                        </span>
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, i) in dataRows" :key="i">
                    <td
                      v-for="col in dataColumns"
                      :key="col"
                      class="text-xs whitespace-nowrap max-w-xs truncate"
                      :style="{ fontFamily: 'var(--font-code)' }"
                      :title="String(row[col] ?? '')"
                    >
                      <span
                        v-if="row[col] === null"
                        :style="{ color: 'var(--text-muted)', fontStyle: 'italic' }"
                      >NULL</span>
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

<style scoped>
.table-tree-item {
  padding: 8px 12px;
  cursor: pointer;
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-secondary);
  font-size: 13px;
  transition: all var(--transition-fast);
}
.table-tree-item:hover {
  background: var(--bg-hover);
  color: var(--accent-cyan);
}
.table-tree-item.active {
  background: var(--glow-cyan);
  color: var(--accent-cyan);
  box-shadow: inset 3px 0 0 var(--accent-cyan);
  text-shadow: 0 0 6px var(--glow-cyan);
}

.tab-btn {
  padding: 12px 16px;
  font-size: 13px;
  font-family: var(--font-heading);
  letter-spacing: 1px;
  border-bottom: 2px solid transparent;
  color: var(--text-secondary);
  background: transparent;
  cursor: pointer;
  transition: all var(--transition-fast);
  margin-bottom: -1px;
}
.tab-btn:hover {
  color: var(--accent-cyan);
}
.tab-btn.active {
  border-bottom-color: var(--accent-cyan);
  color: var(--accent-cyan);
  text-shadow: 0 0 8px var(--glow-cyan);
}

.cyber-table thead th {
  cursor: pointer;
}
.cyber-table thead th:hover {
  background: var(--bg-hover);
}
</style>
