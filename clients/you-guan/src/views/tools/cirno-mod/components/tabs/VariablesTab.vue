<script setup lang="ts">
// Variables Tab - 变量表格编辑器
// 功能：虚拟滚动 + 行内编辑 + 批量操作
import { invoke } from '@tauri-apps/api/core'
import { useMessage } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { VariableInfo } from '../../types'

const message = useMessage()
const { pushLog, connectionStatus } = useCirnoData()
const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 数据 ────────────────────────────────────────────────────────────────────
const allVariables = ref<VariableInfo[]>([])
const loading = ref(false)
const searchKeyword = ref('')

// 过滤后的变量列表（按 ID 或名称）
const filteredVariables = computed<VariableInfo[]>(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  if (!kw) return allVariables.value
  return allVariables.value.filter(
    (v) => String(v.id).includes(kw) || v.name.toLowerCase().includes(kw),
  )
})

// ─── 选择 ────────────────────────────────────────────────────────────────────
const selectedIds = ref<Set<number>>(new Set())
const selectedCount = computed(() => selectedIds.value.size)

// 头部复选框状态
const headerCheckState = computed<'all' | 'none' | 'partial'>(() => {
  if (filteredVariables.value.length === 0) return 'none'
  let selectedInFilter = 0
  for (const v of filteredVariables.value) {
    if (selectedIds.value.has(v.id)) selectedInFilter++
  }
  if (selectedInFilter === 0) return 'none'
  if (selectedInFilter === filteredVariables.value.length) return 'all'
  return 'partial'
})

function toggleSelect(id: number) {
  const next = new Set(selectedIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selectedIds.value = next
}

function toggleSelectAll() {
  const next = new Set(selectedIds.value)
  if (headerCheckState.value === 'all') {
    // 取消当前过滤范围内所有选择
    filteredVariables.value.forEach((v) => next.delete(v.id))
  } else {
    // 选中当前过滤范围内所有
    filteredVariables.value.forEach((v) => next.add(v.id))
  }
  selectedIds.value = next
}

function clearSelection() {
  selectedIds.value = new Set()
}

// ─── 虚拟滚动 ──────────────────────────────────────────────────────────────────
const ROW_HEIGHT = 36
const BUFFER = 8
const bodyRef = ref<HTMLElement | null>(null)
const visibleStart = ref(0)
const visibleEnd = ref(50)

const totalHeight = computed(() => filteredVariables.value.length * ROW_HEIGHT)

// 可见行（带 _idx 用于绝对定位）
const visibleItems = computed<Array<VariableInfo & { _idx: number }>>(() => {
  const start = Math.max(0, visibleStart.value - BUFFER)
  const end = Math.min(filteredVariables.value.length, visibleEnd.value + BUFFER)
  const result: Array<VariableInfo & { _idx: number }> = []
  for (let i = start; i < end; i++) {
    const src = filteredVariables.value[i]
    result.push({ ...src, _idx: i })
  }
  return result
})

function handleScroll(e: Event) {
  const target = e.target as HTMLElement
  const start = Math.floor(target.scrollTop / ROW_HEIGHT)
  const visibleCount = Math.ceil(target.clientHeight / ROW_HEIGHT)
  visibleStart.value = start
  visibleEnd.value = start + visibleCount
}

function recalculateViewport() {
  if (!bodyRef.value) return
  const start = Math.floor(bodyRef.value.scrollTop / ROW_HEIGHT)
  const visibleCount = Math.ceil(bodyRef.value.clientHeight / ROW_HEIGHT)
  visibleStart.value = start
  visibleEnd.value = start + visibleCount
}

let resizeObserver: ResizeObserver | null = null

// ─── 加载数据 ──────────────────────────────────────────────────────────────────
async function loadData() {
  if (!isConnected.value) return
  loading.value = true
  try {
    const raw = await invoke<unknown>('cirno_get_variables_batch')
    if (!Array.isArray(raw)) {
      allVariables.value = []
      return
    }
    allVariables.value = raw.map(
      (item: unknown): VariableInfo => {
        const obj = (item ?? {}) as Record<string, unknown>
        return {
          id: Number(obj.id ?? 0),
          name: String(obj.name ?? ''),
          value: Number(obj.value ?? 0),
        }
      },
    )
    pushLog('INFO', '加载变量', `${allVariables.value.length} 项`, 'success')
  } catch (e) {
    message.error(`加载变量失败: ${String(e)}`)
    pushLog('ERROR', '加载变量', '', `fail: ${String(e)}`)
  } finally {
    loading.value = false
  }
}

// ─── 行内编辑 ──────────────────────────────────────────────────────────────────
const editingId = ref<number | null>(null)
const editingValue = ref('')
const submitting = ref(false)
const editInputEl = ref<HTMLInputElement | null>(null)

function setEditInputRef(el: unknown) {
  editInputEl.value = (el as HTMLInputElement | null) ?? null
}

function startEdit(item: VariableInfo) {
  if (submitting.value) return
  editingId.value = item.id
  editingValue.value = String(item.value)
  nextTick(() => {
    editInputEl.value?.focus()
    editInputEl.value?.select()
  })
}

function cancelEdit() {
  // 提交中时不允许取消（避免 blur 与提交竞争）
  if (submitting.value) return
  editingId.value = null
  editingValue.value = ''
}

async function commitEdit(item: VariableInfo) {
  if (submitting.value) return
  if (editingId.value !== item.id) return

  const trimmed = editingValue.value.trim()
  const newVal = parseInt(trimmed, 10)
  if (trimmed === '' || isNaN(newVal)) {
    message.error('请输入有效整数')
    editingId.value = null
    editingValue.value = ''
    return
  }

  // 没有变化直接关闭
  if (newVal === item.value) {
    editingId.value = null
    editingValue.value = ''
    return
  }

  submitting.value = true
  const oldVal = item.value
  try {
    await invoke('cirno_set_variable', { id: item.id, value: newVal })
    // 更新本地
    const target = allVariables.value.find((v) => v.id === item.id)
    if (target) target.value = newVal
    pushLog(
      'INFO',
      '修改变量',
      `#${item.id} ${item.name || '(未使用)'}`,
      `success: ${oldVal} -> ${newVal}`,
    )
    message.success(`变量 #${item.id} 已设置为 ${newVal}`)
  } catch (e) {
    message.error(`修改变量失败: ${String(e)}`)
    pushLog(
      'ERROR',
      '修改变量',
      `#${item.id} ${item.name || '(未使用)'}`,
      `fail: ${String(e)}`,
    )
    // 失败回滚：本地数据未改，无需操作
  } finally {
    submitting.value = false
    editingId.value = null
    editingValue.value = ''
  }
}

// ─── 批量操作 ──────────────────────────────────────────────────────────────────
const batchModalVisible = ref(false)
const batchValueInput = ref('')
const batchSubmitting = ref(false)
const zeroConfirmVisible = ref(false)

const batchInputEl = ref<HTMLInputElement | null>(null)

function setBatchInputRef(el: unknown) {
  batchInputEl.value = (el as HTMLInputElement | null) ?? null
}

function openBatchModal() {
  if (selectedIds.value.size === 0) return
  batchValueInput.value = ''
  batchModalVisible.value = true
  nextTick(() => {
    batchInputEl.value?.focus()
    batchInputEl.value?.select()
  })
}

function closeBatchModal() {
  if (batchSubmitting.value) return
  batchModalVisible.value = false
}

async function confirmBatchSet() {
  const trimmed = batchValueInput.value.trim()
  const newVal = parseInt(trimmed, 10)
  if (trimmed === '' || isNaN(newVal)) {
    message.error('请输入有效整数')
    return
  }

  batchSubmitting.value = true
  const ids = Array.from(selectedIds.value)
  let successCount = 0
  let failCount = 0

  for (const id of ids) {
    try {
      await invoke('cirno_set_variable', { id, value: newVal })
      const target = allVariables.value.find((v) => v.id === id)
      if (target) target.value = newVal
      successCount++
    } catch {
      failCount++
    }
  }

  pushLog(
    'INFO',
    '批量设置变量',
    `${ids.length} 项 -> ${newVal}`,
    `success: ${successCount}, fail: ${failCount}`,
  )
  if (failCount === 0) {
    message.success(`成功设置 ${successCount} 个变量为 ${newVal}`)
  } else {
    message.warning(`成功 ${successCount} 个，失败 ${failCount} 个`)
  }

  batchSubmitting.value = false
  batchModalVisible.value = false
}

function handleBatchZero() {
  if (selectedIds.value.size === 0) return
  zeroConfirmVisible.value = true
}

async function confirmBatchZero() {
  if (selectedIds.value.size === 0) {
    zeroConfirmVisible.value = false
    return
  }
  batchSubmitting.value = true
  const ids = Array.from(selectedIds.value)
  let successCount = 0
  let failCount = 0

  for (const id of ids) {
    try {
      await invoke('cirno_set_variable', { id, value: 0 })
      const target = allVariables.value.find((v) => v.id === id)
      if (target) target.value = 0
      successCount++
    } catch {
      failCount++
    }
  }

  pushLog(
    'INFO',
    '批量清零变量',
    `${ids.length} 项`,
    `success: ${successCount}, fail: ${failCount}`,
  )
  if (failCount === 0) {
    message.success(`成功清零 ${successCount} 个变量`)
  } else {
    message.warning(`成功 ${successCount} 个，失败 ${failCount} 个`)
  }

  batchSubmitting.value = false
  zeroConfirmVisible.value = false
}

// ─── 生命周期 ──────────────────────────────────────────────────────────────────
onMounted(() => {
  loadData().then(() => {
    nextTick(recalculateViewport)
  })
  if (bodyRef.value) {
    resizeObserver = new ResizeObserver(() => recalculateViewport())
    resizeObserver.observe(bodyRef.value)
  }
})

onActivated(() => {
  if (isConnected.value) {
    loadData()
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div class="variables-tab">
    <!-- 顶部工具栏（始终显示） -->
    <div class="tab-toolbar">
      <div class="toolbar-left">
        <button class="tool-btn" :disabled="loading || !isConnected" @click="loadData">
          <span class="tool-btn-icon" :class="{ spinning: loading }">↻</span>
          <span>刷新</span>
        </button>
        <div class="search-box">
          <span class="search-icon">⌕</span>
          <input
            v-model="searchKeyword"
            class="search-input"
            placeholder="按 ID 或名称搜索..."
          />
        </div>
        <span v-if="selectedCount > 0" class="selected-info">
          选中 {{ selectedCount }} 项
        </span>
        <span v-else-if="filteredVariables.length > 0" class="total-info">
          共 {{ filteredVariables.length }} 项
        </span>
      </div>

      <!-- 批量操作工具栏（选中时显示） -->
      <div v-if="selectedCount > 0" class="toolbar-right">
        <button
          class="tool-btn tool-btn-primary"
          :disabled="batchSubmitting"
          @click="openBatchModal"
        >
          批量设置值
        </button>
        <button
          class="tool-btn tool-btn-warning"
          :disabled="batchSubmitting"
          @click="handleBatchZero"
        >
          清零
        </button>
        <button class="tool-btn" @click="clearSelection">取消选择</button>
      </div>
    </div>

    <!-- 表格区 -->
    <div class="vtable">
      <!-- 表头 -->
      <div class="vtable-header">
        <div class="vtable-row">
          <div class="cell cell-check">
            <n-checkbox
              :checked="headerCheckState === 'all'"
              :indeterminate="headerCheckState === 'partial'"
              @update:checked="toggleSelectAll"
            />
          </div>
          <div class="cell cell-id">ID</div>
          <div class="cell cell-name">名称</div>
          <div class="cell cell-value">当前值</div>
          <div class="cell cell-action">操作</div>
        </div>
      </div>

      <!-- 表体（虚拟滚动） -->
      <div ref="bodyRef" class="vtable-body" @scroll="handleScroll">
        <div class="vtable-spacer" :style="{ height: totalHeight + 'px' }">
          <div
            v-for="item in visibleItems"
            :key="item.id"
            class="vtable-row"
            :class="{ 'row-selected': selectedIds.has(item.id) }"
            :style="{
              top: item._idx * ROW_HEIGHT + 'px',
              height: ROW_HEIGHT + 'px',
            }"
          >
            <div class="cell cell-check">
              <n-checkbox
                :checked="selectedIds.has(item.id)"
                @update:checked="toggleSelect(item.id)"
              />
            </div>
            <div class="cell cell-id">{{ item.id }}</div>
            <div class="cell cell-name">
              <span v-if="item.name" class="var-name" :title="item.name">{{ item.name }}</span>
              <span v-else class="var-unused">(未使用)</span>
            </div>
            <div class="cell cell-value" @dblclick="startEdit(item)">
              <input
                v-if="editingId === item.id"
                :ref="setEditInputRef"
                v-model="editingValue"
                class="value-input"
                type="text"
                :disabled="submitting"
                @keydown.enter="commitEdit(item)"
                @keydown.esc="cancelEdit"
                @blur="commitEdit(item)"
              />
              <span v-else class="value-text" title="双击编辑">{{ item.value }}</span>
            </div>
            <div class="cell cell-action">
              <button class="row-btn" @click="startEdit(item)">编辑</button>
            </div>
          </div>

          <!-- 空状态 -->
          <div v-if="!isConnected" class="empty-state">未连接到游戏</div>
          <div
            v-else-if="loading && allVariables.length === 0"
            class="empty-state"
          >
            加载中...
          </div>
          <div
            v-else-if="filteredVariables.length === 0"
            class="empty-state"
          >
            {{ searchKeyword ? '没有匹配的变量' : '暂无变量数据，点击刷新加载' }}
          </div>
        </div>
      </div>
    </div>

    <!-- 批量设置值 弹窗 -->
    <div
      v-if="batchModalVisible"
      class="modal-mask"
      :class="{ 'modal-mask-locked': batchSubmitting }"
      @click.self="closeBatchModal"
    >
      <div class="modal-box">
        <div class="modal-title">批量设置值</div>
        <div class="modal-desc">将选中的 {{ selectedCount }} 个变量设置为：</div>
        <input
          :ref="setBatchInputRef"
          v-model="batchValueInput"
          class="modal-input"
          type="text"
          placeholder="输入整数值"
          @keydown.enter="confirmBatchSet"
        />
        <div class="modal-actions">
          <button
            class="tool-btn"
            :disabled="batchSubmitting"
            @click="closeBatchModal"
          >
            取消
          </button>
          <button
            class="tool-btn tool-btn-primary"
            :disabled="batchSubmitting"
            @click="confirmBatchSet"
          >
            {{ batchSubmitting ? '提交中...' : '确定' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 批量清零确认 弹窗 -->
    <div
      v-if="zeroConfirmVisible"
      class="modal-mask"
      :class="{ 'modal-mask-locked': batchSubmitting }"
      @click.self="!batchSubmitting && (zeroConfirmVisible = false)"
    >
      <div class="modal-box">
        <div class="modal-title">确认清零</div>
        <div class="modal-desc">将清零 {{ selectedCount }} 个变量，是否继续？</div>
        <div class="modal-actions">
          <button
            class="tool-btn"
            :disabled="batchSubmitting"
            @click="zeroConfirmVisible = false"
          >
            取消
          </button>
          <button
            class="tool-btn tool-btn-warning"
            :disabled="batchSubmitting"
            @click="confirmBatchZero"
          >
            {{ batchSubmitting ? '提交中...' : '确定清零' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.variables-tab {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-color);
  color: var(--color-text-primary);
  overflow: hidden;
}

// ─── 顶部工具栏 ──────────────────────────────────────────────────────────────
.tab-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, var(--color-bg-dark) 100%);
  border-bottom: 1px solid var(--color-border-purple-2);
  flex-shrink: 0;
  min-height: 44px;
}

.toolbar-left,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.tool-btn {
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
  font-weight: 500;
  cursor: pointer;
  transition: all 0.18s ease;
  white-space: nowrap;
  letter-spacing: 0.3px;

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:active:not(:disabled) {
    transform: translateY(1px);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.tool-btn-primary {
  background: linear-gradient(135deg, rgba(255, 143, 163, 0.18), rgba(147, 112, 219, 0.18));
  border-color: var(--color-border-pink);
  color: var(--color-primary-light);

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.3), rgba(147, 112, 219, 0.3));
  }
}

.tool-btn-warning {
  background: rgba(250, 204, 21, 0.12);
  border-color: rgba(250, 204, 21, 0.4);
  color: #facc15;

  &:hover:not(:disabled) {
    background: rgba(250, 204, 21, 0.22);
    border-color: rgba(250, 204, 21, 0.6);
    color: #fde047;
  }
}

.tool-btn-icon {
  display: inline-flex;
  font-size: 12px;
  line-height: 1;
}

.spinning {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.search-box {
  position: relative;
}

.search-icon {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 14px;
  color: var(--text-color-3);
  pointer-events: none;
}

.search-input {
  width: 240px;
  height: 28px;
  padding: 0 10px 0 26px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  outline: none;
  transition: all 0.18s ease;

  &::placeholder {
    color: var(--text-color-3);
  }

  &:hover {
    border-color: var(--color-border-pink-hover);
  }

  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }
}

.selected-info {
  font-size: 12px;
  color: var(--color-primary-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  padding: 4px 10px;
  background: var(--color-bg-pink-subtle);
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  white-space: nowrap;
}

.total-info {
  font-size: 12px;
  color: var(--text-color-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: nowrap;
}

// ─── 表格 ────────────────────────────────────────────────────────────────────
.vtable {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  position: relative;
}

.vtable-header {
  flex-shrink: 0;
  background: linear-gradient(180deg, rgba(147, 112, 219, 0.2), rgba(147, 112, 219, 0.08));
  border-bottom: 1px solid var(--color-border-purple-3);

  .vtable-row {
    position: relative;
    background: transparent;
    border-bottom: none;
  }

  .cell {
    font-size: 11px;
    font-weight: 600;
    color: var(--color-secondary-light);
    text-transform: uppercase;
    letter-spacing: 0.6px;
  }
}

.vtable-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  position: relative;

  &::-webkit-scrollbar {
    width: 8px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(34, 34, 74, 0.3);
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 4px;

    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}

.vtable-spacer {
  position: relative;
  width: 100%;
}

.vtable-row {
  display: flex;
  align-items: center;
  width: 100%;
  border-bottom: 1px solid var(--color-border-purple);
  background: transparent;
  transition: background 0.12s ease;

  &:hover {
    background: var(--color-bg-pink-subtle);
  }

  &.row-selected {
    background: rgba(147, 112, 219, 0.22);

    &:hover {
      background: rgba(147, 112, 219, 0.3);
    }
  }
}

// 表体行使用绝对定位（虚拟滚动）
.vtable-body .vtable-row {
  position: absolute;
  left: 0;
  right: 0;
}

.cell {
  padding: 0 10px;
  display: flex;
  align-items: center;
  font-size: 12px;
  height: 100%;
  overflow: hidden;
  box-sizing: border-box;

  &.cell-check {
    width: 44px;
    justify-content: center;
    padding: 0;
    flex-shrink: 0;
  }

  &.cell-id {
    width: 70px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--text-color-2);
    flex-shrink: 0;
  }

  &.cell-name {
    flex: 1;
    min-width: 0;
    color: var(--color-text-primary);
  }

  &.cell-value {
    width: 140px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--color-primary-light);
    flex-shrink: 0;
  }

  &.cell-action {
    width: 80px;
    justify-content: center;
    padding: 0;
    flex-shrink: 0;
  }
}

.var-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  width: 100%;
}

.var-unused {
  color: var(--text-color-3);
  font-style: italic;
}

.value-text {
  cursor: pointer;
  display: inline-block;
  width: 100%;
  padding: 2px 4px;
  border-radius: 3px;
  transition: background 0.12s ease;

  &:hover {
    background: var(--color-bg-pink-subtle);
  }
}

.value-input {
  width: 100%;
  height: 26px;
  padding: 0 8px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-primary);
  border-radius: 3px;
  color: var(--color-primary-light);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  outline: none;
  box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
}

.row-btn {
  height: 22px;
  padding: 0 10px;
  background: transparent;
  border: 1px solid var(--color-border-purple-3);
  border-radius: 3px;
  color: var(--text-color-1);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
    background: var(--color-bg-pink-subtle);
  }
}

.empty-state {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  color: var(--text-color-3);
  font-size: 13px;
  font-style: italic;
  pointer-events: none;
  white-space: nowrap;
}

// ─── 批量设置值 弹窗 ──────────────────────────────────────────────────────────
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  backdrop-filter: blur(2px);
}

.modal-mask-locked {
  cursor: not-allowed;
}

.modal-box {
  background: var(--color-bg-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 8px;
  padding: 20px;
  min-width: 320px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
}

.modal-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-primary-light);
  margin-bottom: 8px;
  letter-spacing: 0.3px;
}

.modal-desc {
  font-size: 12px;
  color: var(--text-color-2);
  margin-bottom: 12px;
}

.modal-input {
  width: 100%;
  height: 32px;
  padding: 0 10px;
  background: var(--color-bg-input-dark);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  outline: none;
  box-sizing: border-box;

  &:focus {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
