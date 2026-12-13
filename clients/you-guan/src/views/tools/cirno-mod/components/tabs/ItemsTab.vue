<script setup lang="ts">
// Items Tab - 物品浏览器
// 三栏布局：分类树 + 物品表格 + 物品详情
// 支持搜索、排序、行内编辑数量、批量操作、JSON 导出
import { onActivated } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { useMessage, NPopconfirm } from 'naive-ui'
import { save } from '@tauri-apps/plugin-dialog'
import { writeTextFile } from '@tauri-apps/plugin-fs'
import { useCirnoData } from '../../composables/useCirnoData'
import type { ItemInfo, DataItem, DataWeapon, DataArmor, ActorInfo } from '../../types'

const message = useMessage()
const { connectionStatus, pushLog } = useCirnoData()

// ─── 数据状态 ────────────────────────────────────────────────────────────────
const items = ref<ItemInfo[]>([])
const dataItems = ref<DataItem[]>([])
const dataWeapons = ref<DataWeapon[]>([])
const dataArmors = ref<DataArmor[]>([])
// 队伍角色：用于详情面板"可使用角色"展示
const actors = ref<ActorInfo[]>([])
const loading = ref(false)

// 数据库索引：方便查找武器/防具的 params
const dataWeaponMap = computed(() => {
  const m = new Map<number, DataWeapon>()
  dataWeapons.value.forEach((w) => m.set(w.id, w))
  return m
})
const dataArmorMap = computed(() => {
  const m = new Map<number, DataArmor>()
  dataArmors.value.forEach((a) => m.set(a.id, a))
  return m
})

// ─── UI 状态 ─────────────────────────────────────────────────────────────────
// keyitem 对应 RPG Maker 中 itypeId=4 的 item（关键物品/重要物品）
type CategoryKey = 'all' | 'item' | 'weapon' | 'armor' | 'keyitem'
type SortKey = 'id' | 'name' | 'count' | 'price' | 'kind'
type ParamKey = 'mhp' | 'mmp' | 'atk' | 'def' | 'mat' | 'mdf' | 'agi' | 'luk'

const selectedCategory = ref<CategoryKey>('all')
const searchKeyword = ref('')
// 选中行用 `${kind}:${id}` 唯一标识（不同 kind 的 id 可能重复）
const selectedKeys = ref<Set<string>>(new Set())
const detailKey = ref<string | null>(null)
const sortKey = ref<SortKey | null>(null)
const sortOrder = ref<'asc' | 'desc'>('asc')

// 行内编辑数量
const editingKey = ref<string | null>(null)
const editingCountInput = ref('')

// 行内编辑 input ref 映射：用 itemKey 精准定位元素，避免 querySelector 选错
const editInputRefs = new Map<string, HTMLInputElement>()

function setEditInputRef(key: string, el: HTMLInputElement | null) {
  if (el) {
    editInputRefs.set(key, el)
  } else {
    editInputRefs.delete(key)
  }
}

// 详情面板数量输入
const detailCountInput = ref('')

// 批量操作弹窗
const batchModal = ref<{ visible: boolean; mode: 'setCount' | 'delete'; count: string }>({
  visible: false,
  mode: 'setCount',
  count: '',
})

// ─── 分类配置 ────────────────────────────────────────────────────────────────
// 重要物品（keyitem）= kind=item 且 itype=4 的物品；普通"道具"分类需排除这些
const categoryConfig: { key: CategoryKey; label: string; kind: ItemInfo['kind'] | null }[] = [
  { key: 'all', label: '全部', kind: null },
  { key: 'item', label: '道具', kind: 'item' },
  { key: 'weapon', label: '武器', kind: 'weapon' },
  { key: 'armor', label: '防具', kind: 'armor' },
  { key: 'keyitem', label: '重要物品', kind: 'item' },
]

// 判断是否为"重要物品"（itype=4 的 item）
function isKeyItem(it: ItemInfo): boolean {
  return it.kind === 'item' && it.itype === 4
}

const categoryCounts = computed(() => {
  const counts: Record<CategoryKey, number> = {
    all: 0,
    item: 0,
    weapon: 0,
    armor: 0,
    keyitem: 0,
  }
  items.value.forEach((it) => {
    counts.all++
    if (isKeyItem(it)) {
      counts.keyitem++
    } else {
      // weapon/armor 直接按 kind 计；普通 item 排除 itype=4
      counts[it.kind]++
    }
  })
  return counts
})

// ─── 类型标签配置 ──────────────────────────────────────────────────────────────
const kindMeta: Record<ItemInfo['kind'], { label: string; cls: string; icon: string }> = {
  item: { label: '道具', cls: 'tag-item', icon: '◇' },
  weapon: { label: '武器', cls: 'tag-weapon', icon: '◆' },
  armor: { label: '防具', cls: 'tag-armor', icon: '◈' },
}

const paramLabels: { key: ParamKey; label: string }[] = [
  { key: 'mhp', label: '最大HP' },
  { key: 'mmp', label: '最大MP' },
  { key: 'atk', label: '攻击' },
  { key: 'def', label: '防御' },
  { key: 'mat', label: '魔攻' },
  { key: 'mdf', label: '魔防' },
  { key: 'agi', label: '敏捷' },
  { key: 'luk', label: '幸运' },
]

// ─── 工具函数 ────────────────────────────────────────────────────────────────
function itemKey(it: ItemInfo): string {
  return `${it.kind}:${it.id}`
}

function findItemByKey(key: string): ItemInfo | undefined {
  return items.value.find((it) => itemKey(it) === key)
}

const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 过滤 + 排序 ──────────────────────────────────────────────────────────────
const filteredItems = computed(() => {
  let list = items.value
  const cat = selectedCategory.value
  if (cat === 'keyitem') {
    // 仅显示 itype=4 的 item
    list = list.filter((it) => isKeyItem(it))
  } else if (cat === 'item') {
    // 普通道具：排除重要物品
    list = list.filter((it) => it.kind === 'item' && !isKeyItem(it))
  } else if (cat !== 'all') {
    // weapon / armor：按 kind 过滤
    list = list.filter((it) => it.kind === cat)
  }
  const kw = searchKeyword.value.trim().toLowerCase()
  if (kw) {
    list = list.filter((it) => {
      return String(it.id).includes(kw) || it.name.toLowerCase().includes(kw)
    })
  }
  return list
})

const sortedItems = computed(() => {
  const list = [...filteredItems.value]
  if (!sortKey.value) return list
  const k = sortKey.value
  const dir = sortOrder.value === 'asc' ? 1 : -1
  return list.sort((a, b) => {
    const av = a[k]
    const bv = b[k]
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
    return String(av).localeCompare(String(bv)) * dir
  })
})

function toggleSort(key: SortKey) {
  if (sortKey.value === key) {
    sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortOrder.value = 'asc'
  }
}

function sortIndicator(key: SortKey): string {
  if (sortKey.value !== key) return ''
  return sortOrder.value === 'asc' ? '▲' : '▼'
}

// ─── 选中状态 ────────────────────────────────────────────────────────────────
const allSelected = computed(() => {
  return (
    filteredItems.value.length > 0 &&
    filteredItems.value.every((it) => selectedKeys.value.has(itemKey(it)))
  )
})

const someSelected = computed(() => selectedKeys.value.size > 0 && !allSelected.value)

const selectedItems = computed(() => {
  return items.value.filter((it) => selectedKeys.value.has(itemKey(it)))
})

function toggleSelectAll() {
  const next = new Set(selectedKeys.value)
  if (allSelected.value) {
    filteredItems.value.forEach((it) => next.delete(itemKey(it)))
  } else {
    filteredItems.value.forEach((it) => next.add(itemKey(it)))
  }
  selectedKeys.value = next
}

function toggleSelect(it: ItemInfo) {
  const next = new Set(selectedKeys.value)
  const k = itemKey(it)
  if (next.has(k)) next.delete(k)
  else next.add(k)
  selectedKeys.value = next
}

function clearSelection() {
  selectedKeys.value = new Set()
}

// ─── 详情面板 ────────────────────────────────────────────────────────────────
const detailItem = computed<ItemInfo | null>(() => {
  if (!detailKey.value) return null
  return findItemByKey(detailKey.value) ?? null
})

const detailParams = computed<{ [K in ParamKey]: number } | null>(() => {
  const it = detailItem.value
  if (!it) return null
  if (it.kind === 'weapon') return dataWeaponMap.value.get(it.id)?.params ?? null
  if (it.kind === 'armor') return dataArmorMap.value.get(it.id)?.params ?? null
  return null
})

function selectDetail(it: ItemInfo) {
  detailKey.value = itemKey(it)
  detailCountInput.value = String(it.count)
}

// ─── 数据加载 ────────────────────────────────────────────────────────────────
async function loadItems() {
  if (!isConnected.value) return
  loading.value = true
  try {
    const list = await invoke<ItemInfo[]>('cirno_get_items')
    items.value = list
    pushLog('INFO', '查询', '背包物品', `success (${list.length})`)
  } catch (e) {
    message.error(`加载物品失败: ${e}`)
    pushLog('ERROR', '查询', '背包物品', 'fail')
  } finally {
    loading.value = false
  }
}

async function loadDataDatabases() {
  try {
    const [di, dw, da] = await Promise.all([
      invoke<DataItem[]>('cirno_get_data_items'),
      invoke<DataWeapon[]>('cirno_get_data_weapons'),
      invoke<DataArmor[]>('cirno_get_data_armors'),
    ])
    dataItems.value = di
    dataWeapons.value = dw
    dataArmors.value = da
  } catch (e) {
    // 数据库失败不阻塞主流程
    console.warn('加载数据库失败:', e)
  }
}

// 加载队伍角色（用于详情面板"可使用角色"展示，加载一次即可）
async function loadActors() {
  if (!isConnected.value) return
  try {
    actors.value = await invoke<ActorInfo[]>('cirno_get_actors')
  } catch (e) {
    // 角色加载失败不阻塞主流程
    console.warn('加载队伍角色失败:', e)
  }
}

async function refresh() {
  await loadItems()
}

// ─── 数量修改 ────────────────────────────────────────────────────────────────
async function setItemCount(it: ItemInfo, count: number): Promise<boolean> {
  if (!Number.isFinite(count) || count < 0) {
    message.error('数量必须为非负整数')
    return false
  }
  try {
    await invoke('cirno_set_item', { id: it.id, kind: it.kind, count })
    // 仅更新本地 count，不重新拉全量
    const target = items.value.find((x) => itemKey(x) === itemKey(it))
    if (target) target.count = count
    pushLog(
      'INFO',
      '修改数量',
      `${kindMeta[it.kind].label} ${it.name}(#${it.id})`,
      `success → ${count}`,
    )
    return true
  } catch (e) {
    message.error(`修改失败: ${e}`)
    pushLog(
      'ERROR',
      '修改数量',
      `${kindMeta[it.kind].label} ${it.name}(#${it.id})`,
      'fail',
    )
    return false
  }
}

// 行内编辑
async function startEditCount(it: ItemInfo) {
  editingKey.value = itemKey(it)
  editingCountInput.value = String(it.count)
  await nextTick()
  const input = editInputRefs.get(itemKey(it))
  input?.focus()
  input?.select()
}

async function commitEditCount(it: ItemInfo) {
  if (editingKey.value !== itemKey(it)) return
  const key = itemKey(it)
  const input = editInputRefs.get(key)
  const raw = input?.value ?? editingCountInput.value
  const n = parseInt(raw, 10)
  if (isNaN(n) || n < 0) {
    message.error('数量必须为非负整数')
    // 验证失败不关闭 editingKey，让用户修正
    input?.focus()
    input?.select()
    return
  }
  // 验证通过，关闭编辑模式
  editingKey.value = null
  if (n === it.count) return
  await setItemCount(it, n)
}

function cancelEditCount() {
  editingKey.value = null
  editingCountInput.value = ''
}

// 详情面板提交
async function commitDetailCount() {
  const it = detailItem.value
  if (!it) return
  const n = parseInt(detailCountInput.value, 10)
  if (!Number.isFinite(n) || n < 0) {
    message.error('数量必须为非负整数')
    return
  }
  if (n === it.count) return
  const ok = await setItemCount(it, n)
  if (ok) {
    detailCountInput.value = String(it.count)
    message.success(`已设置 ${it.name} 数量为 ${n}`)
  }
}

// 单行删除（数量设为 0）
async function deleteItem(it: ItemInfo) {
  const ok = await setItemCount(it, 0)
  if (ok) message.success(`已删除 ${it.name}`)
}

// ─── 批量操作 ────────────────────────────────────────────────────────────────
function openBatchSetCount() {
  if (!selectedItems.value.length) return
  batchModal.value = { visible: true, mode: 'setCount', count: '' }
}

function openBatchDelete() {
  if (!selectedItems.value.length) return
  batchModal.value = { visible: true, mode: 'delete', count: '' }
}

async function confirmBatch() {
  const modal = batchModal.value
  const targets = selectedItems.value
  if (!targets.length) {
    batchModal.value = { ...modal, visible: false }
    return
  }

  if (modal.mode === 'setCount') {
    const n = parseInt(modal.count, 10)
    if (!Number.isFinite(n) || n < 0) {
      message.error('数量必须为非负整数')
      return
    }
    batchModal.value = { ...modal, visible: false }
    let ok = 0
    for (const it of targets) {
      if (await setItemCount(it, n)) ok++
    }
    message.success(`已设置 ${ok}/${targets.length} 个物品数量为 ${n}`)
  } else {
    batchModal.value = { ...modal, visible: false }
    let ok = 0
    for (const it of targets) {
      if (await setItemCount(it, 0)) ok++
    }
    message.success(`已删除 ${ok}/${targets.length} 个物品`)
    clearSelection()
  }
}

function cancelBatch() {
  batchModal.value = { ...batchModal.value, visible: false }
}

// ─── 导出 JSON ────────────────────────────────────────────────────────────────
async function exportJSON() {
  const targets = selectedItems.value
  if (!targets.length) {
    message.warning('请先选中要导出的物品')
    return
  }
  const payload = targets.map((it) => ({
    id: it.id,
    kind: it.kind,
    name: it.name,
    description: it.description,
    iconIndex: it.iconIndex,
    price: it.price,
    count: it.count,
    itype: it.itype ?? null,
  }))
  const json = JSON.stringify(payload, null, 2)
  try {
    const path = await save({
      title: '导出物品 JSON',
      defaultPath: `cirno-items-${Date.now()}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (!path) return
    await writeTextFile(path, json)
    message.success(`已导出到 ${path}`)
    pushLog('INFO', '导出', `物品 JSON (${targets.length})`, `success → ${path}`)
  } catch (e) {
    message.error(`导出失败: ${e}`)
    pushLog('ERROR', '导出', '物品 JSON', 'fail')
  }
}

// ─── 生命周期 ────────────────────────────────────────────────────────────────
onMounted(() => {
  loadDataDatabases()
  loadActors()
  if (isConnected.value) loadItems()
})

onActivated(() => {
  if (isConnected.value) {
    loadItems()
  }
})

// 连接成功后自动拉取一次（用户可能在打开 tab 后才连接）
watch(isConnected, (val) => {
  if (val) {
    loadItems()
    loadActors()
  }
})
</script>

<template>
  <div class="items-tab h-full flex">
    <!-- 左侧：分类树 -->
    <aside class="category-tree">
      <div class="tree-header">
        <span class="tree-title">分类</span>
      </div>
      <ul class="tree-list">
        <li
          v-for="cat in categoryConfig"
          :key="cat.key"
          :class="['tree-item', { active: selectedCategory === cat.key }]"
          @click="selectedCategory = cat.key"
        >
          <span class="tree-label">{{ cat.label }}</span>
          <span class="tree-count">{{ categoryCounts[cat.key] }}</span>
        </li>
      </ul>
    </aside>

    <!-- 中间：表格区 -->
    <section class="items-main flex-1 flex flex-col min-w-0">
      <!-- 顶部工具栏 -->
      <div class="main-toolbar">
        <button class="it-btn" :disabled="loading || !isConnected" @click="refresh">
          <span :class="['it-btn-icon', { spinning: loading }]">↻</span>
          <span>刷新</span>
        </button>
        <div class="search-box">
          <span class="search-icon">⌕</span>
          <input
            v-model="searchKeyword"
            class="search-input"
            placeholder="按名称或 ID 搜索..."
          />
        </div>
        <div class="info-text">
          共 {{ filteredItems.length }} / {{ items.length }} 项
          <span v-if="selectedKeys.size"> · 选中 {{ selectedKeys.size }}</span>
        </div>
      </div>

      <!-- 表格 -->
      <div class="table-wrapper">
        <table class="items-table">
          <thead>
            <tr>
              <th class="col-check">
                <input
                  type="checkbox"
                  :checked="allSelected"
                  :indeterminate.prop="someSelected"
                  @change="toggleSelectAll"
                />
              </th>
              <th class="col-id sortable" @click="toggleSort('id')">
                ID<span class="sort-ind">{{ sortIndicator('id') }}</span>
              </th>
              <th class="col-kind sortable" @click="toggleSort('kind')">
                类型<span class="sort-ind">{{ sortIndicator('kind') }}</span>
              </th>
              <th class="col-name sortable" @click="toggleSort('name')">
                名称<span class="sort-ind">{{ sortIndicator('name') }}</span>
              </th>
              <th class="col-count sortable" @click="toggleSort('count')">
                数量<span class="sort-ind">{{ sortIndicator('count') }}</span>
              </th>
              <th class="col-price sortable" @click="toggleSort('price')">
                价格<span class="sort-ind">{{ sortIndicator('price') }}</span>
              </th>
              <th class="col-desc">描述</th>
              <th class="col-actions">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="it in sortedItems"
              :key="itemKey(it)"
              :class="['item-row', {
                selected: selectedKeys.has(itemKey(it)),
                detail: detailKey === itemKey(it),
              }]"
              @click="selectDetail(it)"
            >
              <td class="col-check" @click.stop>
                <input
                  type="checkbox"
                  :checked="selectedKeys.has(itemKey(it))"
                  @change="toggleSelect(it)"
                />
              </td>
              <td class="col-id">{{ it.id }}</td>
              <td class="col-kind">
                <span :class="['kind-tag', kindMeta[it.kind].cls]">
                  <span class="kind-icon">{{ kindMeta[it.kind].icon }}</span>
                  {{ kindMeta[it.kind].label }}
                </span>
              </td>
              <td class="col-name">{{ it.name }}</td>
              <td class="col-count" @click.stop>
                <div v-if="editingKey === itemKey(it)" class="count-edit">
                  <input
                    :ref="(el) => setEditInputRef(itemKey(it), el as HTMLInputElement | null)"
                    v-model="editingCountInput"
                    class="count-edit-input"
                    type="number"
                    min="0"
                    @keyup.enter="commitEditCount(it)"
                    @keyup.esc="cancelEditCount"
                    @blur="commitEditCount(it)"
                  />
                </div>
                <div v-else class="count-display" @click="startEditCount(it)">
                  <span class="count-num">{{ it.count }}</span>
                  <span class="count-edit-hint">改</span>
                </div>
              </td>
              <td class="col-price">{{ it.price }}</td>
              <td class="col-desc" :title="it.description">
                <span class="desc-text">{{ it.description || '—' }}</span>
              </td>
              <td class="col-actions" @click.stop>
                <button class="row-btn" @click="startEditCount(it)">改</button>
                <n-popconfirm @positive-click="deleteItem(it)">
                  <template #trigger>
                    <button class="row-btn row-btn-danger">删</button>
                  </template>
                  确认删除 {{ it.name }}？
                </n-popconfirm>
              </td>
            </tr>
            <tr v-if="!sortedItems.length">
              <td colspan="8" class="empty-row">
                {{ isConnected ? (loading ? '加载中...' : '暂无物品') : '未连接到游戏' }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 批量操作工具栏 -->
      <transition name="slide-up">
        <div v-if="selectedKeys.size > 0" class="batch-toolbar">
          <span class="batch-info">已选中 {{ selectedKeys.size }} 个物品</span>
          <div class="batch-actions">
            <button class="batch-btn" @click="openBatchSetCount">设置数量</button>
            <button class="batch-btn batch-btn-danger" @click="openBatchDelete">
              删除选中
            </button>
            <button class="batch-btn batch-btn-secondary" @click="exportJSON">
              导出 JSON
            </button>
            <button class="batch-btn batch-btn-ghost" @click="clearSelection">
              取消选择
            </button>
          </div>
        </div>
      </transition>
    </section>

    <!-- 右侧：物品详情 -->
    <aside class="item-detail">
      <div v-if="!detailItem" class="detail-empty">
        <span class="empty-icon">◆</span>
        <p class="empty-text">点击表格行查看物品详情</p>
      </div>
      <div v-else class="detail-content">
        <div :class="['detail-icon', kindMeta[detailItem.kind].cls]">
          {{ kindMeta[detailItem.kind].icon }}
        </div>
        <h3 class="detail-name">{{ detailItem.name }}</h3>
        <div class="detail-tags">
          <span :class="['kind-tag', kindMeta[detailItem.kind].cls]">
            {{ kindMeta[detailItem.kind].label }}
          </span>
          <span class="meta-tag">ID: {{ detailItem.id }}</span>
        </div>
        <div class="detail-meta">
          <div class="meta-row">
            <span class="meta-label">价格</span>
            <span class="meta-value">{{ detailItem.price }}</span>
          </div>
          <div class="meta-row">
            <span class="meta-label">当前数量</span>
            <span class="meta-value">{{ detailItem.count }}</span>
          </div>
          <div v-if="detailItem.itype !== undefined" class="meta-row">
            <span class="meta-label">道具类型</span>
            <span class="meta-value">{{ detailItem.itype }}</span>
          </div>
        </div>
        <div class="detail-section">
          <div class="section-label">描述</div>
          <div class="section-content">{{ detailItem.description || '—' }}</div>
        </div>
        <div v-if="detailParams" class="detail-section">
          <div class="section-label">参数</div>
          <div class="params-grid">
            <div v-for="p in paramLabels" :key="p.key" class="param-cell">
              <span class="param-label">{{ p.label }}</span>
              <span class="param-value">{{ detailParams[p.key] }}</span>
            </div>
          </div>
        </div>
        <div v-if="actors.length" class="detail-section">
          <div class="section-label">队伍角色</div>
          <div class="actor-list">
            <div v-for="actor in actors" :key="actor.id" class="actor-item">
              <span class="actor-name">{{ actor.name }}</span>
              <span class="actor-class">
                {{ actor.className || '—' }}
                <span class="actor-level">Lv.{{ actor.level }}</span>
              </span>
            </div>
          </div>
        </div>
        <div class="detail-section">
          <div class="section-label">修改数量</div>
          <div class="count-edit-row">
            <input
              v-model="detailCountInput"
              class="count-input"
              type="number"
              min="0"
              @keyup.enter="commitDetailCount"
            />
            <button class="apply-btn" @click="commitDetailCount">应用</button>
          </div>
        </div>
      </div>
    </aside>

    <!-- 批量操作弹窗 -->
    <n-modal
      v-model:show="batchModal.visible"
      :mask-closable="true"
      :close-on-esc="true"
    >
      <div class="batch-modal">
        <h3 class="modal-title">
          {{ batchModal.mode === 'setCount' ? '批量设置数量' : '确认删除' }}
        </h3>
        <p class="modal-desc">
          <template v-if="batchModal.mode === 'setCount'">
            将设置 {{ selectedKeys.size }} 个选中物品的数量为指定值
          </template>
          <template v-else>
            将把 {{ selectedKeys.size }} 个选中物品的数量设为 0（即从背包删除），此操作不可恢复
          </template>
        </p>
        <div v-if="batchModal.mode === 'setCount'" class="modal-input-row">
          <input
            v-model="batchModal.count"
            class="modal-input"
            type="number"
            min="0"
            placeholder="请输入数量"
          />
        </div>
        <div class="modal-actions">
          <button class="modal-btn modal-btn-ghost" @click="cancelBatch">取消</button>
          <button
            :class="['modal-btn', batchModal.mode === 'delete' ? 'modal-btn-danger' : 'modal-btn-primary']"
            @click="confirmBatch"
          >
            {{ batchModal.mode === 'setCount' ? '确定' : '删除' }}
          </button>
        </div>
      </div>
    </n-modal>
  </div>
</template>

<style lang="scss" scoped>
// ─── 根容器 ──────────────────────────────────────────────────────────────────
.items-tab {
  width: 100%;
  height: 100%;
  background: var(--bg-color);
  color: var(--text-color);
  font-size: 13px;
  overflow: hidden;
}

// ─── 左侧：分类树 ──────────────────────────────────────────────────────────────
.category-tree {
  width: 200px;
  flex-shrink: 0;
  background: var(--color-bg-deep);
  border-right: 1px solid var(--color-border-purple-2);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.tree-header {
  padding: 12px 16px 8px;
  border-bottom: 1px solid var(--color-border-purple-2);
  flex-shrink: 0;
}

.tree-title {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 1.8px;
  color: var(--text-color-3);
  text-transform: uppercase;
}

.tree-list {
  list-style: none;
  margin: 0;
  padding: 6px;
  flex: 1;
  overflow-y: auto;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: rgba(34, 34, 74, 0.3); }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;
    &:hover { background: var(--color-border-pink-hover); }
  }
}

.tree-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.18s ease;
  color: var(--text-color-1);
  font-size: 13px;
  margin-bottom: 2px;
  border: 1px solid transparent;

  &:hover {
    background: var(--color-bg-pink-subtle);
    color: var(--color-primary-light);
  }

  &.active {
    background: var(--color-bg-pink-active);
    color: var(--color-primary-light);
    border-color: var(--color-border-pink);
  }
}

.tree-label {
  letter-spacing: 0.5px;
}

.tree-count {
  font-size: 11px;
  color: var(--text-color-3);
  background: var(--color-bg-input-dark);
  padding: 1px 7px;
  border-radius: 9px;
  min-width: 24px;
  text-align: center;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.tree-item.active .tree-count {
  background: rgba(255, 143, 163, 0.25);
  color: var(--color-primary-light);
}

// ─── 中间：主区 ────────────────────────────────────────────────────────────────
.items-main {
  background: var(--bg-color);
  min-width: 0;
}

.main-toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 12px;
  background: var(--color-bg-deep);
  border-bottom: 1px solid var(--color-border-purple-2);
  flex-shrink: 0;
}

.it-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 12px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.it-btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;

  &.spinning {
    animation: it-spin 0.8s linear infinite;
  }
}

@keyframes it-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.search-box {
  position: relative;
  flex: 1;
  max-width: 320px;
}

.search-icon {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 13px;
  color: var(--text-color-3);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 28px;
  padding: 0 10px 0 26px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  transition: all 0.18s ease;

  &::placeholder { color: var(--text-color-3); }
  &:hover { border-color: var(--color-border-pink-hover); }
  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }
}

.info-text {
  margin-left: auto;
  font-size: 11px;
  color: var(--text-color-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.3px;
  white-space: nowrap;
}

// ─── 表格 ────────────────────────────────────────────────────────────────────
.table-wrapper {
  flex: 1;
  min-height: 0;
  overflow: auto;

  &::-webkit-scrollbar { width: 8px; height: 8px; }
  &::-webkit-scrollbar-track { background: rgba(34, 34, 74, 0.3); }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 4px;
    &:hover { background: var(--color-border-pink-hover); }
  }
}

.items-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  font-size: 12px;
}

.items-table thead {
  position: sticky;
  top: 0;
  z-index: 2;
  background: var(--color-bg-deep);
}

.items-table th {
  padding: 8px 10px;
  text-align: left;
  font-weight: 500;
  color: var(--text-color-2);
  font-size: 11px;
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--color-border-purple-3);
  white-space: nowrap;
  user-select: none;

  &.sortable {
    cursor: pointer;
    &:hover { color: var(--color-primary-light); }
  }

  &.col-check { width: 36px; text-align: center; }
  &.col-id { width: 60px; text-align: right; }
  &.col-kind { width: 92px; }
  &.col-name { width: 140px; }
  &.col-count { width: 96px; }
  &.col-price { width: 80px; text-align: right; }
  &.col-desc { min-width: 120px; }
  &.col-actions { width: 96px; text-align: center; }
}

.sort-ind {
  display: inline-block;
  margin-left: 4px;
  font-size: 9px;
  color: var(--color-primary);
  min-width: 8px;
}

.items-table td {
  padding: 6px 10px;
  border-bottom: 1px solid rgba(147, 112, 219, 0.1);
  color: var(--text-color-1);
  vertical-align: middle;
  overflow: hidden;
}

.item-row {
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover { background: rgba(147, 112, 219, 0.08); }
  // 选中行：紫色背景
  &.selected {
    background: rgba(147, 112, 219, 0.22);
    &:hover { background: rgba(147, 112, 219, 0.28); }
  }
  // 详情行：左侧粉紫色强调条
  &.detail {
    box-shadow: inset 3px 0 0 var(--color-primary);
  }
}

.col-check {
  text-align: center;
  input { cursor: pointer; vertical-align: middle; }
}

.col-id {
  text-align: right;
  color: var(--text-color-3);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}

.col-price {
  text-align: right;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--color-secondary-light);
}

.col-name {
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.col-desc {
  .desc-text {
    display: block;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-color-2);
    font-size: 11px;
  }
}

.col-actions {
  text-align: center;
  white-space: nowrap;
}

// ─── 类型标签 ────────────────────────────────────────────────────────────────
.kind-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 10px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.5px;
  border: 1px solid transparent;
  white-space: nowrap;
}

.kind-icon {
  font-size: 10px;
  line-height: 1;
}

.tag-item {
  color: #4ade80;
  background: rgba(74, 222, 128, 0.12);
  border-color: rgba(74, 222, 128, 0.3);
}

.tag-weapon {
  color: #f87171;
  background: rgba(248, 113, 113, 0.12);
  border-color: rgba(248, 113, 113, 0.3);
}

.tag-armor {
  color: #60a5fa;
  background: rgba(96, 165, 250, 0.12);
  border-color: rgba(96, 165, 250, 0.3);
}

// ─── 数量单元格 ────────────────────────────────────────────────────────────────
.count-display {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: text;
  padding: 2px 6px;
  border-radius: 3px;
  transition: background 0.15s ease;

  &:hover {
    background: var(--color-bg-pink-subtle);
  }
}

.count-num {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--color-text-primary);
  font-weight: 600;
  min-width: 24px;
}

.count-edit-hint {
  font-size: 9px;
  color: var(--text-color-3);
  opacity: 0;
  transition: opacity 0.15s ease;
}

.count-display:hover .count-edit-hint { opacity: 1; }

.count-edit-input {
  width: 64px;
  height: 22px;
  padding: 0 6px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-primary);
  border-radius: 3px;
  color: var(--color-text-primary);
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  outline: none;
  box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);

  // 隐藏原生 number 输入的 spinner
  &::-webkit-inner-spin-button,
  &::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
}

// ─── 行按钮 ──────────────────────────────────────────────────────────────────
.row-btn {
  height: 22px;
  padding: 0 9px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 3px;
  color: var(--text-color-1);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.15s ease;
  margin: 0 2px;

  &:hover {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &.row-btn-danger {
    color: #fca5a5;
    border-color: rgba(239, 68, 68, 0.4);
    &:hover {
      background: rgba(239, 68, 68, 0.18);
      border-color: rgba(239, 68, 68, 0.6);
      color: #fecaca;
    }
  }
}

.empty-row {
  text-align: center;
  padding: 48px 0;
  color: var(--text-color-3);
  font-style: italic;
  font-size: 12px;
}

// ─── 批量工具栏 ────────────────────────────────────────────────────────────────
.batch-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  background: linear-gradient(
    180deg,
    rgba(255, 143, 163, 0.12),
    rgba(147, 112, 219, 0.18)
  );
  border-top: 1px solid var(--color-border-pink);
  flex-shrink: 0;
}

.batch-info {
  font-size: 12px;
  color: var(--color-primary-light);
  font-weight: 600;
  letter-spacing: 0.3px;
}

.batch-actions {
  display: flex;
  gap: 8px;
}

.batch-btn {
  height: 26px;
  padding: 0 12px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;

  &:hover {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &.batch-btn-danger {
    color: #fca5a5;
    border-color: rgba(239, 68, 68, 0.4);
    background: rgba(239, 68, 68, 0.1);
    &:hover {
      background: rgba(239, 68, 68, 0.22);
      border-color: rgba(239, 68, 68, 0.6);
      color: #fecaca;
    }
  }

  &.batch-btn-secondary {
    color: var(--color-secondary-light);
    border-color: var(--color-border-purple-3);
    background: var(--color-bg-purple-subtle);
    &:hover {
      background: var(--color-bg-purple);
      border-color: var(--color-border-purple-4);
      color: var(--color-secondary-light);
    }
  }

  &.batch-btn-ghost {
    background: transparent;
    border-color: var(--color-border-purple-3);
    color: var(--text-color-2);
    &:hover {
      background: var(--color-bg-input-dark);
      color: var(--text-color-1);
      border-color: var(--color-border-purple-3);
    }
  }
}

.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.25s ease;
}
.slide-up-enter-from,
.slide-up-leave-to {
  transform: translateY(100%);
  opacity: 0;
}

// ─── 右侧：详情 ────────────────────────────────────────────────────────────────
.item-detail {
  width: 280px;
  flex-shrink: 0;
  background: var(--color-bg-deep);
  border-left: 1px solid var(--color-border-purple-2);
  overflow-y: auto;
  display: flex;
  flex-direction: column;

  &::-webkit-scrollbar { width: 6px; }
  &::-webkit-scrollbar-track { background: rgba(34, 34, 74, 0.3); }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;
    &:hover { background: var(--color-border-pink-hover); }
  }
}

.detail-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-color-3);

  .empty-icon {
    font-size: 36px;
    color: var(--color-border-purple-4);
  }
  .empty-text {
    font-size: 12px;
    margin: 0;
    font-style: italic;
    letter-spacing: 0.3px;
  }
}

.detail-content {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.detail-icon {
  width: 64px;
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 32px;
  border-radius: 12px;
  margin: 4px auto 0;
  border: 1px solid;

  &.tag-item {
    background: rgba(74, 222, 128, 0.1);
    border-color: rgba(74, 222, 128, 0.3);
    color: #4ade80;
  }
  &.tag-weapon {
    background: rgba(248, 113, 113, 0.1);
    border-color: rgba(248, 113, 113, 0.3);
    color: #f87171;
  }
  &.tag-armor {
    background: rgba(96, 165, 250, 0.1);
    border-color: rgba(96, 165, 250, 0.3);
    color: #60a5fa;
  }
}

.detail-name {
  margin: 0;
  text-align: center;
  font-size: 16px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: 0.3px;
  word-break: break-word;
}

.detail-tags {
  display: flex;
  justify-content: center;
  gap: 6px;
  flex-wrap: wrap;
}

.meta-tag {
  font-size: 10px;
  color: var(--text-color-2);
  background: var(--color-bg-input-dark);
  padding: 2px 7px;
  border-radius: 9px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  border: 1px solid var(--color-border-purple-2);
}

.detail-meta {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 6px;
}

.meta-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
}

.meta-label {
  color: var(--text-color-2);
  letter-spacing: 0.3px;
}

.meta-value {
  color: var(--color-text-primary);
  font-weight: 600;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.detail-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.section-label {
  font-size: 10px;
  color: var(--text-color-3);
  letter-spacing: 1.4px;
  text-transform: uppercase;
  font-weight: 700;
}

.section-content {
  font-size: 12px;
  color: var(--text-color-1);
  line-height: 1.6;
  background: var(--color-bg-input-dark);
  padding: 8px 10px;
  border-radius: 4px;
  border: 1px solid var(--color-border-purple-2);
  word-break: break-word;
}

.params-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
}

.param-cell {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 8px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 3px;
  font-size: 11px;
}

.param-label { color: var(--text-color-2); }
.param-value {
  color: var(--color-secondary-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-weight: 600;
}

// ─── 队伍角色列表 ────────────────────────────────────────────────────────────
.actor-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--color-bg-input-dark);
  padding: 8px 10px;
  border-radius: 4px;
  border: 1px solid var(--color-border-purple-2);
}

.actor-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 12px;
  padding: 3px 0;
  border-bottom: 1px solid rgba(147, 112, 219, 0.08);

  &:last-child { border-bottom: none; }
}

.actor-name {
  color: var(--color-text-primary);
  font-weight: 500;
  letter-spacing: 0.3px;
}

.actor-class {
  color: var(--text-color-3);
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.actor-level {
  color: var(--color-secondary-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 10px;
}

.count-edit-row {
  display: flex;
  gap: 6px;
}

.count-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  transition: all 0.18s ease;

  &::-webkit-inner-spin-button,
  &::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }
}

.apply-btn {
  height: 28px;
  padding: 0 14px;
  background: linear-gradient(
    135deg,
    rgba(255, 143, 163, 0.2),
    rgba(147, 112, 219, 0.2)
  );
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  color: var(--color-primary-light);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;

  &:hover {
    background: linear-gradient(
      135deg,
      rgba(255, 143, 163, 0.3),
      rgba(147, 112, 219, 0.3)
    );
    border-color: var(--color-border-pink-hover);
  }
}

// ─── 批量操作弹窗 ────────────────────────────────────────────────────────────────
.batch-modal {
  width: 380px;
  max-width: 90vw;
  background: var(--color-bg-dark);
  border: 1px solid var(--color-border-purple-4);
  border-radius: 8px;
  padding: 20px;
  box-shadow: 0 12px 36px rgba(0, 0, 0, 0.5);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--color-text-primary);
  letter-spacing: 0.3px;
}

.modal-desc {
  margin: 0;
  font-size: 12px;
  color: var(--text-color-2);
  line-height: 1.6;
}

.modal-input-row {
  display: flex;
}

.modal-input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 13px;
  outline: none;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  transition: all 0.18s ease;

  &::-webkit-inner-spin-button,
  &::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.modal-btn {
  height: 30px;
  padding: 0 16px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s ease;
  letter-spacing: 0.3px;

  &.modal-btn-primary {
    background: linear-gradient(
      135deg,
      rgba(255, 143, 163, 0.25),
      rgba(147, 112, 219, 0.25)
    );
    border-color: var(--color-border-pink);
    color: var(--color-primary-light);
    &:hover {
      background: linear-gradient(
        135deg,
        rgba(255, 143, 163, 0.4),
        rgba(147, 112, 219, 0.4)
      );
      border-color: var(--color-border-pink-hover);
    }
  }

  &.modal-btn-danger {
    background: rgba(239, 68, 68, 0.18);
    border-color: rgba(239, 68, 68, 0.5);
    color: #fca5a5;
    &:hover {
      background: rgba(239, 68, 68, 0.3);
      border-color: rgba(239, 68, 68, 0.7);
      color: #fecaca;
    }
  }

  &.modal-btn-ghost {
    background: transparent;
    color: var(--text-color-2);
    &:hover {
      background: var(--color-bg-input-dark);
      color: var(--text-color-1);
    }
  }
}

// ─── 原生 checkbox 样式（暗色主题适配） ─────────────────────────────────────────
input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  width: 14px;
  height: 14px;
  border: 1px solid var(--color-border-purple-4);
  border-radius: 3px;
  background: var(--color-bg-input-dark);
  cursor: pointer;
  position: relative;
  transition: all 0.15s ease;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }

  &:checked {
    background: var(--color-primary);
    border-color: var(--color-primary);

    &::after {
      content: '';
      position: absolute;
      left: 4px;
      top: 1px;
      width: 4px;
      height: 8px;
      border: solid #fff;
      border-width: 0 2px 2px 0;
      transform: rotate(45deg);
    }
  }

  &:indeterminate {
    background: var(--color-primary);
    border-color: var(--color-primary);

    &::after {
      content: '';
      position: absolute;
      left: 2px;
      top: 5px;
      width: 8px;
      height: 2px;
      background: #fff;
      border-radius: 1px;
    }
  }
}
</style>
