<script setup lang="ts">
// Switches Tab - 开关表格编辑器
// 功能：虚拟滚动 + Toggle 切换 + 批量操作（全开/全关/反转）
import { invoke } from '@tauri-apps/api/core'
import { useMessage } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { SwitchInfo } from '../../types'

const message = useMessage()
const { connectionStatus, pushLog } = useCirnoData()

// ─── 连接状态 ──────────────────────────────────────────────────────────────────
const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 数据 ────────────────────────────────────────────────────────────────────
const allSwitches = ref<SwitchInfo[]>([])
const loading = ref(false)
const searchKeyword = ref('')

// 过滤后的开关列表（按 ID 或名称）
const filteredSwitches = computed<SwitchInfo[]>(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  if (!kw) return allSwitches.value
  return allSwitches.value.filter(
    (s) => String(s.id).includes(kw) || s.name.toLowerCase().includes(kw),
  )
})

// ─── 选择 ────────────────────────────────────────────────────────────────────
const selectedIds = ref<Set<number>>(new Set())
const selectedCount = computed(() => selectedIds.value.size)

// 头部复选框状态
const headerCheckState = computed<'all' | 'none' | 'partial'>(() => {
  if (filteredSwitches.value.length === 0) return 'none'
  let selectedInFilter = 0
  for (const s of filteredSwitches.value) {
    if (selectedIds.value.has(s.id)) selectedInFilter++
  }
  if (selectedInFilter === 0) return 'none'
  if (selectedInFilter === filteredSwitches.value.length) return 'all'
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
    filteredSwitches.value.forEach((s) => next.delete(s.id))
  } else {
    filteredSwitches.value.forEach((s) => next.add(s.id))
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

const totalHeight = computed(() => filteredSwitches.value.length * ROW_HEIGHT)

// 可见行（带 _idx 用于绝对定位）
const visibleItems = computed<Array<SwitchInfo & { _idx: number }>>(() => {
  const start = Math.max(0, visibleStart.value - BUFFER)
  const end = Math.min(filteredSwitches.value.length, visibleEnd.value + BUFFER)
  const result: Array<SwitchInfo & { _idx: number }> = []
  for (let i = start; i < end; i++) {
    const src = filteredSwitches.value[i]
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
    const raw = await invoke<unknown>('cirno_get_switches_batch')
    if (!Array.isArray(raw)) {
      allSwitches.value = []
      return
    }
    allSwitches.value = raw.map(
      (item: unknown): SwitchInfo => {
        const obj = (item ?? {}) as Record<string, unknown>
        return {
          id: Number(obj.id ?? 0),
          name: String(obj.name ?? ''),
          value: Boolean(obj.value),
        }
      },
    )
    pushLog('INFO', '加载开关', `${allSwitches.value.length} 项`, 'success')
  } catch (e) {
    message.error(`加载开关失败: ${String(e)}`)
    pushLog('ERROR', '加载开关', '', `fail: ${String(e)}`)
  } finally {
    loading.value = false
  }
}

// ─── 单个切换 ──────────────────────────────────────────────────────────────────
// 正在提交中的开关 ID 集合
const switchingIds = ref<Set<number>>(new Set())

async function toggleSwitch(item: SwitchInfo, newVal: boolean) {
  // 已在提交中，忽略
  if (switchingIds.value.has(item.id)) return
  // 没有变化（理论上不会触发，但兜底）
  if (newVal === item.value) return

  const loadingSet = new Set(switchingIds.value)
  loadingSet.add(item.id)
  switchingIds.value = loadingSet

  const oldVal = item.value
  try {
    await invoke('cirno_set_switch', { id: item.id, value: newVal })
    // 成功后更新本地
    const target = allSwitches.value.find((s) => s.id === item.id)
    if (target) target.value = newVal
    pushLog(
      'INFO',
      '修改开关',
      `#${item.id} ${item.name || '(未使用)'}`,
      `success: ${oldVal} -> ${newVal}`,
    )
  } catch (e) {
    message.error(`修改开关失败: ${String(e)}`)
    pushLog(
      'ERROR',
      '修改开关',
      `#${item.id} ${item.name || '(未使用)'}`,
      `fail: ${String(e)}`,
    )
    // 失败时本地值未改，n-switch 会因 :value 绑定 item.value 自动回滚
  } finally {
    const next = new Set(switchingIds.value)
    next.delete(item.id)
    switchingIds.value = next
  }
}

// ─── 批量操作 ──────────────────────────────────────────────────────────────────
const batchSubmitting = ref(false)
const batchInvertConfirmVisible = ref(false)
const batchInvertCount = computed(() => selectedIds.value.size)

// 批量设置选中开关为指定值
async function batchSet(value: boolean, actionName: string) {
  if (selectedIds.value.size === 0) return
  batchSubmitting.value = true
  const ids = Array.from(selectedIds.value)
  let successCount = 0
  let failCount = 0

  for (const id of ids) {
    try {
      await invoke('cirno_set_switch', { id, value })
      const target = allSwitches.value.find((s) => s.id === id)
      if (target) target.value = value
      successCount++
    } catch {
      failCount++
    }
  }

  pushLog(
    'INFO',
    actionName,
    `${ids.length} 项 -> ${value}`,
    `success: ${successCount}, fail: ${failCount}`,
  )
  if (failCount === 0) {
    message.success(`成功${actionName} ${successCount} 个开关`)
  } else {
    message.warning(`成功 ${successCount} 个，失败 ${failCount} 个`)
  }

  batchSubmitting.value = false
}

function handleBatchOpen() {
  batchSet(true, '批量开启开关')
}

function handleBatchClose() {
  batchSet(false, '批量关闭开关')
}

async function handleBatchInvert() {
  if (selectedIds.value.size === 0) return
  batchInvertConfirmVisible.value = true
}

async function confirmBatchInvert() {
  if (selectedIds.value.size === 0) return
  batchSubmitting.value = true
  const ids = Array.from(selectedIds.value)
  let successCount = 0
  let failCount = 0

  for (const id of ids) {
    const target = allSwitches.value.find((s) => s.id === id)
    if (!target) {
      failCount++
      continue
    }
    const newVal = !target.value
    try {
      await invoke('cirno_set_switch', { id, value: newVal })
      target.value = newVal
      successCount++
    } catch {
      failCount++
    }
  }

  pushLog(
    'INFO',
    '反转开关',
    `${ids.length} 项`,
    `success: ${successCount}, fail: ${failCount}`,
  )
  if (failCount === 0) {
    message.success(`成功反转 ${successCount} 个开关`)
  } else {
    message.warning(`成功 ${successCount} 个，失败 ${failCount} 个`)
  }

  batchSubmitting.value = false
  batchInvertConfirmVisible.value = false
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
  if (isConnected.value) loadData()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
})
</script>

<template>
  <div class="switches-tab">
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
        <span v-else-if="filteredSwitches.length > 0" class="total-info">
          共 {{ filteredSwitches.length }} 项
        </span>
      </div>

      <!-- 批量操作工具栏（选中时显示） -->
      <div v-if="selectedCount > 0" class="toolbar-right">
        <button
          class="tool-btn tool-btn-primary"
          :disabled="batchSubmitting"
          @click="handleBatchOpen"
        >
          批量开启
        </button>
        <button
          class="tool-btn tool-btn-warning"
          :disabled="batchSubmitting"
          @click="handleBatchClose"
        >
          批量关闭
        </button>
        <button
          class="tool-btn tool-btn-secondary"
          :disabled="batchSubmitting"
          @click="handleBatchInvert"
        >
          反转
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
          <div class="cell cell-status">状态</div>
          <div class="cell cell-action">说明</div>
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
              <span v-if="item.name" class="sw-name" :title="item.name">{{ item.name }}</span>
              <span v-else class="sw-unused">(未使用)</span>
            </div>
            <div class="cell cell-status">
              <n-switch
                :value="item.value"
                :loading="switchingIds.has(item.id)"
                :disabled="batchSubmitting"
                size="small"
                @update:value="(val: boolean) => toggleSwitch(item, val)"
              />
              <span :class="['status-label', item.value ? 'on' : 'off']">
                {{ item.value ? 'ON' : 'OFF' }}
              </span>
            </div>
            <div class="cell cell-action">
              <span class="hint-text">点击切换</span>
            </div>
          </div>

          <!-- 空状态 -->
          <div
            v-if="filteredSwitches.length === 0 && !loading"
            class="empty-state"
          >
            {{
              searchKeyword
                ? '没有匹配的开关'
                : isConnected
                  ? '暂无开关数据'
                  : '未连接到游戏'
            }}
          </div>

          <!-- 加载中提示 -->
          <div v-if="loading && allSwitches.length === 0" class="empty-state">
            加载中...
          </div>
        </div>
      </div>
    </div>

    <!-- 批量反转确认弹窗 -->
    <div
      v-if="batchInvertConfirmVisible"
      class="modal-mask"
      @click.self="batchInvertConfirmVisible = false"
    >
      <div class="modal-box">
        <div class="modal-title">确认反转</div>
        <div class="modal-desc">
          将反转 {{ batchInvertCount }} 个开关的值，是否继续？
        </div>
        <div class="modal-actions">
          <button
            class="tool-btn"
            :disabled="batchSubmitting"
            @click="batchInvertConfirmVisible = false"
          >
            取消
          </button>
          <button
            class="tool-btn tool-btn-secondary"
            :disabled="batchSubmitting"
            @click="confirmBatchInvert"
          >
            {{ batchSubmitting ? '提交中...' : '确认' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.switches-tab {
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
  background: linear-gradient(135deg, rgba(74, 222, 128, 0.18), rgba(147, 112, 219, 0.18));
  border-color: rgba(74, 222, 128, 0.4);
  color: #86efac;

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, rgba(74, 222, 128, 0.3), rgba(147, 112, 219, 0.3));
    border-color: rgba(74, 222, 128, 0.6);
    color: #bbf7d0;
  }
}

.tool-btn-warning {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.4);
  color: #fca5a5;

  &:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.22);
    border-color: rgba(239, 68, 68, 0.6);
    color: #fecaca;
  }
}

.tool-btn-secondary {
  background: linear-gradient(135deg, rgba(147, 112, 219, 0.18), rgba(255, 143, 163, 0.18));
  border-color: var(--color-border-purple-4);
  color: var(--color-secondary-light);

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, rgba(147, 112, 219, 0.3), rgba(255, 143, 163, 0.3));
    color: var(--color-primary-light);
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

  &.cell-status {
    width: 160px;
    gap: 10px;
    flex-shrink: 0;
  }

  &.cell-action {
    width: 80px;
    justify-content: center;
    padding: 0;
    flex-shrink: 0;
  }
}

.sw-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  width: 100%;
}

.sw-unused {
  color: var(--text-color-3);
  font-style: italic;
}

.status-label {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.5px;

  &.on {
    color: #86efac;
  }

  &.off {
    color: var(--text-color-3);
  }
}

.hint-text {
  font-size: 11px;
  color: var(--text-color-3);
  font-style: italic;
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

// ─── 批量反转确认 弹窗 ──────────────────────────────────────────────────────────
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

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}
</style>
