<script setup lang="ts">
// Events Tab - 事件管理
// 功能：当前地图事件列表 + 公共事件列表 + 启动/擦除/刷新 + 自开关控制
import { onActivated, onDeactivated, onBeforeUnmount } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { useMessage } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { EventInfo, CommonEventInfo, SelfSwitchMap } from '../../types'
import { TRIGGER_LABELS } from '../../types'

const message = useMessage()
const { connectionStatus, pushLog } = useCirnoData()
const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 当前地图事件 ────────────────────────────────────────────────────────────
const mapEvents = ref<EventInfo[]>([])
const loadingMapEvents = ref(false)
const mapEventSearch = ref('')
let mapEventTimer: number | null = null

const filteredMapEvents = computed(() => {
  const kw = mapEventSearch.value.trim().toLowerCase()
  if (!kw) return mapEvents.value
  return mapEvents.value.filter(
    (e) => String(e.id).includes(kw) || e.name.toLowerCase().includes(kw),
  )
})

async function loadMapEvents() {
  if (!isConnected.value) return
  loadingMapEvents.value = true
  try {
    const list = await invoke<EventInfo[]>('cirno_get_current_events')
    mapEvents.value = list || []
  } catch (e) {
    // 静默失败（可能在加载地图中）
  } finally {
    loadingMapEvents.value = false
  }
}

async function startEvent(ev: EventInfo) {
  try {
    await invoke('cirno_start_event', { eventId: ev.id })
    message.success(`已启动事件 #${ev.id} ${ev.name || ''}`)
    pushLog('INFO', '启动事件', `#${ev.id} ${ev.name}`, 'success')
  } catch (e) {
    message.error(`启动失败: ${e}`)
    pushLog('ERROR', '启动事件', `#${ev.id}`, 'fail')
  }
}

async function eraseEvent(ev: EventInfo) {
  try {
    await invoke('cirno_erase_event', { eventId: ev.id })
    message.success(`已擦除事件 #${ev.id}`)
    pushLog('INFO', '擦除事件', `#${ev.id} ${ev.name}`, 'success')
    // 局部更新状态
    ev.enabled = false
  } catch (e) {
    message.error(`擦除失败: ${e}`)
    pushLog('ERROR', '擦除事件', `#${ev.id}`, 'fail')
  }
}

async function refreshEvents() {
  try {
    await invoke('cirno_refresh_events')
    message.success('事件已刷新')
    await loadMapEvents()
  } catch (e) {
    message.error(`刷新失败: ${e}`)
  }
}

// ─── 自开关控制 ──────────────────────────────────────────────────────────────
const selfSwitchKeys = ['A', 'B', 'C', 'D'] as const
const selfSwitchCache = ref<Record<number, SelfSwitchMap>>({})
const loadingSelfSwitch = ref<Set<string>>(new Set())

async function loadSelfSwitches(evId: number) {
  try {
    const sw = await invoke<SelfSwitchMap>('cirno_get_self_switches', { eventId: evId })
    selfSwitchCache.value[evId] = sw
  } catch {
    // 静默失败
  }
}

async function toggleSelfSwitch(evId: number, key: string, current: boolean) {
  const loadKey = `${evId}-${key}`
  loadingSelfSwitch.value.add(loadKey)
  try {
    const newVal = !current
    await invoke('cirno_set_self_switch', { eventId: evId, key, value: newVal })
    // 更新缓存
    if (selfSwitchCache.value[evId]) {
      selfSwitchCache.value[evId][key as 'A' | 'B' | 'C' | 'D'] = newVal
    } else {
      selfSwitchCache.value[evId] = { A: false, B: false, C: false, D: false, [key]: newVal } as SelfSwitchMap
    }
    pushLog('INFO', '自开关', `事件#${evId} ${key}=${newVal}`, 'success')
  } catch (e) {
    message.error(`设置自开关失败: ${e}`)
  } finally {
    loadingSelfSwitch.value.delete(loadKey)
  }
}

function getSelfSwitch(evId: number, key: string): boolean {
  const sw = selfSwitchCache.value[evId]
  return sw ? sw[key as 'A' | 'B' | 'C' | 'D'] : false
}

function toggleExpandSelfSwitch(evId: number) {
  if (selfSwitchCache.value[evId]) {
    delete selfSwitchCache.value[evId]
  } else {
    loadSelfSwitches(evId)
  }
}

function isSelfSwitchExpanded(evId: number): boolean {
  return !!selfSwitchCache.value[evId]
}

// ─── 公共事件 ────────────────────────────────────────────────────────────────
const commonEvents = ref<CommonEventInfo[]>([])
const loadingCommonEvents = ref(false)
const commonSearch = ref('')

const filteredCommonEvents = computed(() => {
  const kw = commonSearch.value.trim().toLowerCase()
  if (!kw) return commonEvents.value
  return commonEvents.value.filter(
    (e) => String(e.id).includes(kw) || e.name.toLowerCase().includes(kw),
  )
})

async function loadCommonEvents() {
  if (!isConnected.value) return
  loadingCommonEvents.value = true
  try {
    const list = await invoke<CommonEventInfo[]>('cirno_get_common_events')
    commonEvents.value = list || []
  } catch (e) {
    // 静默失败
  } finally {
    loadingCommonEvents.value = false
  }
}

async function startCommonEvent(ev: CommonEventInfo) {
  try {
    await invoke('cirno_start_common_event', { id: ev.id })
    message.success(`已预约公共事件 #${ev.id} ${ev.name || ''}`)
    pushLog('INFO', '启动公共事件', `#${ev.id} ${ev.name}`, 'success')
  } catch (e) {
    message.error(`启动失败: ${e}`)
    pushLog('ERROR', '启动公共事件', `#${ev.id}`, 'fail')
  }
}

// ─── 自动刷新 ────────────────────────────────────────────────────────────────
function startAutoRefresh() {
  stopAutoRefresh()
  mapEventTimer = window.setInterval(() => {
    if (isConnected.value) loadMapEvents()
  }, 5000)
}

function stopAutoRefresh() {
  if (mapEventTimer != null) {
    clearInterval(mapEventTimer)
    mapEventTimer = null
  }
}

// ─── 生命周期 ────────────────────────────────────────────────────────────────
// 注：组件被 keep-alive 包裹，首次挂载时 onActivated 也会触发，故不再重复在 onMounted 中加载
onActivated(() => {
  if (isConnected.value) {
    loadMapEvents()
    loadCommonEvents()
    startAutoRefresh()
  }
})

onDeactivated(() => {
  stopAutoRefresh()
})

onBeforeUnmount(() => {
  stopAutoRefresh()
})
</script>

<template>
  <div class="events-tab h-full flex flex-col">
    <div v-if="!isConnected" class="disconnected-banner">
      未连接到游戏，请先在工具栏连接
    </div>

    <!-- 顶部工具栏 -->
    <div class="ev-header flex items-center justify-between px-5 py-2.5 border-b border-[var(--color-border-purple-2)]">
      <div class="header-title flex items-center gap-2">
        <span class="title-icon">⚡</span>
        <span class="title-text">事件管理</span>
        <span class="title-hint">地图事件 / 公共事件 / 自开关</span>
      </div>
      <button class="tb-btn tb-btn-primary" :disabled="!isConnected || loadingMapEvents" @click="refreshEvents">
        <span class="btn-icon">↻</span>
        <span>{{ loadingMapEvents ? '刷新中...' : '刷新' }}</span>
      </button>
    </div>

    <!-- 主体滚动 -->
    <div class="ev-body flex-1 min-h-0 overflow-y-auto">
      <!-- ─── 当前地图事件 ─── -->
      <section class="ev-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">▣</span>
            <span>当前地图事件</span>
            <span v-if="mapEvents.length" class="section-count">{{ mapEvents.length }} 个</span>
          </div>
          <input v-model="mapEventSearch" class="ev-input" placeholder="搜索 ID/名称..." />
        </div>

        <div v-if="loadingMapEvents && !mapEvents.length" class="empty-hint">
          加载中...
        </div>
        <div v-else-if="!mapEvents.length" class="empty-hint">
          当前地图无事件，或游戏未加载地图
        </div>
        <div v-else class="event-list">
          <div v-for="ev in filteredMapEvents" :key="ev.id" class="event-card" :class="{ disabled: ev.enabled === false }">
            <div class="event-card-head flex items-center gap-2">
              <span class="event-id">#{{ ev.id }}</span>
              <span class="event-name">{{ ev.name || '(未命名)' }}</span>
              <span class="event-coord">({{ ev.rtX ?? ev.x }},{{ ev.rtY ?? ev.y }})</span>
              <span v-if="ev.trigger != null" class="event-trigger" :title="'触发器: ' + (TRIGGER_LABELS[ev.trigger] || ev.trigger)">
                {{ TRIGGER_LABELS[ev.trigger] || ('T' + ev.trigger) }}
              </span>
              <span v-if="ev.enabled === false" class="event-erased-tag">已擦除</span>
              <span class="event-pages">{{ ev.pageCount }} 页</span>
            </div>

            <div class="event-card-actions flex items-center gap-2">
              <button class="tb-btn tb-btn-primary" :disabled="ev.enabled === false" @click="startEvent(ev)">
                <span class="btn-icon">▶</span>
                <span>启动</span>
              </button>
              <button class="tb-btn" :disabled="ev.enabled === false" @click="eraseEvent(ev)">
                <span class="btn-icon">⊘</span>
                <span>擦除</span>
              </button>
              <button class="tb-btn" :class="{ 'tb-btn-active': isSelfSwitchExpanded(ev.id) }" @click="toggleExpandSelfSwitch(ev.id)">
                <span class="btn-icon">⇄</span>
                <span>自开关</span>
              </button>
            </div>

            <!-- 自开关控制面板 -->
            <div v-if="isSelfSwitchExpanded(ev.id)" class="selfswitch-panel">
              <div
                v-for="key in selfSwitchKeys"
                :key="key"
                class="ss-item"
                :class="{ active: getSelfSwitch(ev.id, key) }"
                @click="toggleSelfSwitch(ev.id, key, getSelfSwitch(ev.id, key))"
              >
                <span class="ss-key">{{ key }}</span>
                <span class="ss-state">{{ getSelfSwitch(ev.id, key) ? 'ON' : 'OFF' }}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- ─── 公共事件 ─── -->
      <section class="ev-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">◈</span>
            <span>公共事件</span>
            <span v-if="commonEvents.length" class="section-count">{{ commonEvents.length }} 个</span>
          </div>
          <input v-model="commonSearch" class="ev-input" placeholder="搜索 ID/名称..." />
        </div>

        <div v-if="loadingCommonEvents && !commonEvents.length" class="empty-hint">
          加载中...
        </div>
        <div v-else-if="!commonEvents.length" class="empty-hint">
          无公共事件
        </div>
        <div v-else class="common-event-list">
          <div v-for="ce in filteredCommonEvents" :key="ce.id" class="common-event-card">
            <div class="ce-info flex items-center gap-2 flex-1">
              <span class="event-id">#{{ ce.id }}</span>
              <span class="event-name">{{ ce.name || '(未命名)' }}</span>
              <span v-if="ce.trigger" class="ce-trigger">
                {{ ce.trigger === 1 ? '自动执行' : '并行' }}
                <template v-if="ce.switchId">(SW {{ ce.switchId }})</template>
              </span>
              <span class="ce-cmds">{{ ce.cmdCount }} 指令</span>
            </div>
            <button class="tb-btn tb-btn-primary" @click="startCommonEvent(ce)">
              <span class="btn-icon">▶</span>
              <span>启动</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.events-tab {
  background: var(--bg-color);
  color: var(--text-color);
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.disconnected-banner {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: #fca5a5;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  margin: 8px 16px 0;
}

// ─── 顶部 ──────────────────────────────────────────────────────────────────
.ev-header {
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, transparent 100%);
  flex-shrink: 0;
}

.header-title {
  font-size: 13px;
}

.title-icon {
  color: var(--color-secondary-light);
  font-size: 14px;
}

.title-text {
  color: var(--color-text-primary);
  font-weight: 600;
  letter-spacing: 0.5px;
}

.title-hint {
  color: var(--text-color-3);
  font-size: 11px;
  margin-left: 4px;
}

// ─── 主体 ──────────────────────────────────────────────────────────────────
.ev-body {
  padding: 12px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.ev-section {
  background: var(--color-bg-deep);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 6px;
  padding: 12px 14px;
}

.section-head {
  margin-bottom: 10px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.section-icon {
  color: var(--color-primary-light);
  font-size: 14px;
}

.section-count {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

// ─── 按钮 ──────────────────────────────────────────────────────────────────
.tb-btn {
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

  &:hover:not(:disabled) {
    background: var(--color-bg-pink-subtle);
    border-color: var(--color-border-pink-hover);
    color: var(--color-primary-light);
  }

  &:active:not(:disabled) {
    transform: translateY(1px);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

.tb-btn-primary {
  background: linear-gradient(135deg, rgba(255, 143, 163, 0.18), rgba(147, 112, 219, 0.18));
  border-color: var(--color-border-pink);
  color: var(--color-primary-light);

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.3), rgba(147, 112, 219, 0.3));
  }
}

.tb-btn-active {
  background: linear-gradient(135deg, rgba(255, 143, 163, 0.25), rgba(147, 112, 219, 0.25));
  border-color: var(--color-border-pink);
  color: var(--color-primary-light);
}

.btn-icon {
  font-size: 11px;
  line-height: 1;
}

// ─── 表单元素 ──────────────────────────────────────────────────────────────
.ev-input {
  height: 28px;
  width: 180px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 8px;
  outline: none;
  transition: border-color 0.18s ease;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.empty-hint {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--text-color-3);
}

// ─── 事件卡片 ──────────────────────────────────────────────────────────────
.event-list,
.common-event-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 40vh;
  overflow-y: auto;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(147, 112, 219, 0.3);
    border-radius: 3px;
  }
}

.event-card {
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  padding: 8px 10px;
  transition: border-color 0.18s ease;

  &.disabled {
    opacity: 0.55;
  }

  &:hover {
    border-color: var(--color-border-pink-hover);
  }
}

.event-card-head {
  margin-bottom: 6px;
  flex-wrap: wrap;
}

.event-id {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  color: var(--color-primary-light);
  min-width: 32px;
}

.event-name {
  font-size: 12px;
  color: var(--color-text-primary);
  font-weight: 500;
}

.event-coord {
  font-size: 10px;
  color: var(--text-color-3);
  font-family: ui-monospace, Consolas, monospace;
}

.event-trigger {
  font-size: 10px;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

.event-erased-tag {
  font-size: 10px;
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.2);
  padding: 1px 6px;
  border-radius: 8px;
}

.event-pages {
  font-size: 10px;
  color: var(--text-color-3);
  margin-left: auto;
}

.event-card-actions {
  gap: 6px;
}

// ─── 自开关面板 ────────────────────────────────────────────────────────────
.selfswitch-panel {
  display: flex;
  gap: 6px;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--color-border-purple-2);
}

.ss-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  width: 48px;
  height: 44px;
  background: var(--color-bg-deepest);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.18s ease;
  justify-content: center;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }

  &.active {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.2), rgba(147, 112, 219, 0.2));
    border-color: var(--color-border-pink);
  }
}

.ss-key {
  font-size: 12px;
  font-weight: 700;
  color: var(--color-text-primary);
}

.ss-state {
  font-size: 9px;
  color: var(--text-color-3);

  .ss-item.active & {
    color: var(--color-primary-light);
  }
}

// ─── 公共事件卡片 ──────────────────────────────────────────────────────────
.common-event-card {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  padding: 8px 10px;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }
}

.ce-info {
  flex: 1;
  min-width: 0;
}

.ce-trigger {
  font-size: 10px;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

.ce-cmds {
  font-size: 10px;
  color: var(--text-color-3);
  font-family: ui-monospace, Consolas, monospace;
}
</style>
