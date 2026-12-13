<script setup lang="ts">
// Dashboard Tab - 总览视图
// 展示游戏信息、金币、玩家位置、运行状态等关键数据
// 数据通过 Tauri commands 拉取，每 4 秒自动刷新金币与玩家位置
import { invoke } from '@tauri-apps/api/core'
import { useCirnoData } from '../../composables/useCirnoData'
import type {
  SystemInfo,
  PlayerInfo,
  ActorInfo,
  VariableInfo,
  SwitchInfo,
  MapInfo,
} from '../../types'

const cirno = useCirnoData()

// ─── 数据状态 ─────────────────────────────────────────────────────────────────
const systemInfo = ref<SystemInfo | null>(null)
const gold = ref<number | null>(null)
const playerInfo = ref<PlayerInfo | null>(null)
const actorCount = ref<number | null>(null)
const variableCount = ref<number | null>(null)
const switchActiveCount = ref<number | null>(null)
const maps = ref<MapInfo[]>([])

// ─── 运行时长（前端自计算，从页面挂载开始计时） ────────────────────────────────
const mountTime = ref<number>(Date.now())
// 用 tick 触发响应式刷新（每秒 +1），computed 据此重算时长
const runtimeTick = ref(0)
let runtimeTimer: number | null = null

const runtimeDuration = computed(() => {
  // 引用 tick 以建立响应式依赖
  void runtimeTick.value
  const totalSec = Math.floor((Date.now() - mountTime.value) / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(h)}:${pad(m)}:${pad(s)}`
})

function startRuntimeTimer() {
  if (runtimeTimer !== null) return
  runtimeTimer = window.setInterval(() => {
    runtimeTick.value++
  }, 1000)
}

function stopRuntimeTimer() {
  if (runtimeTimer !== null) {
    clearInterval(runtimeTimer)
    runtimeTimer = null
  }
}

// ─── 错误标记（每个请求独立） ───────────────────────────────────────────────
const systemInfoError = ref(false)
const goldError = ref(false)
const playerError = ref(false)
const actorCountError = ref(false)
const runtimeStatsError = ref(false)

// ─── 错误原因（每个请求独立，截断避免过长） ───────────────────────────────────
const systemInfoErrorMsg = ref<string>('')
const goldErrorMsg = ref<string>('')
const playerErrorMsg = ref<string>('')
const runtimeStatsErrorMsg = ref<string>('')

// ─── 单项加载函数（独立 try/catch，互不影响） ───────────────────────────────
async function loadSystemInfo() {
  try {
    systemInfo.value = await invoke<SystemInfo>('cirno_get_system')
    systemInfoError.value = false
    systemInfoErrorMsg.value = ''
  } catch (e) {
    systemInfoError.value = true
    systemInfoErrorMsg.value = String(e).slice(0, 100)
    console.error('[Dashboard] 加载系统信息失败:', e)
  }
}

async function loadGold() {
  try {
    gold.value = await invoke<number>('cirno_get_gold')
    goldError.value = false
    goldErrorMsg.value = ''
  } catch (e) {
    goldError.value = true
    goldErrorMsg.value = String(e).slice(0, 100)
  }
}

async function loadPlayer() {
  try {
    // 地图列表用于匹配地图名，失败不影响玩家显示
    if (maps.value.length === 0) {
      try {
        maps.value = await invoke<MapInfo[]>('cirno_get_maps')
      } catch {
        // 忽略地图列表加载失败
      }
    }
    const player = await invoke<PlayerInfo>('cirno_get_player')
    const matched = maps.value.find((m) => m.id === player.mapId)
    if (matched && !player.mapName) {
      player.mapName = matched.name
    }
    playerInfo.value = player
    playerError.value = false
    playerErrorMsg.value = ''
  } catch (e) {
    playerError.value = true
    playerErrorMsg.value = String(e).slice(0, 100)
  }
}

async function loadActorCount() {
  try {
    const actors = await invoke<ActorInfo[]>('cirno_get_actors')
    actorCount.value = actors.length
    actorCountError.value = false
  } catch (e) {
    actorCountError.value = true
  }
}

async function loadRuntimeStats() {
  try {
    const [variables, switches] = await Promise.all([
      invoke<VariableInfo[]>('cirno_get_variables_batch'),
      invoke<SwitchInfo[]>('cirno_get_switches_batch'),
    ])
    variableCount.value = variables.length
    switchActiveCount.value = switches.filter((s) => s.value).length
    runtimeStatsError.value = false
    runtimeStatsErrorMsg.value = ''
  } catch (e) {
    runtimeStatsError.value = true
    runtimeStatsErrorMsg.value = String(e).slice(0, 100)
  }
}

// 一次性拉取全部卡片数据
async function loadAll() {
  if (cirno.connectionStatus.value !== 'connected') return
  await Promise.allSettled([
    loadSystemInfo(),
    loadGold(),
    loadPlayer(),
    loadActorCount(),
    loadRuntimeStats(),
  ])
}

// 高频刷新：仅金币与玩家位置
async function refreshFast() {
  if (cirno.connectionStatus.value !== 'connected') return
  await Promise.allSettled([loadGold(), loadPlayer()])
}

// ─── 自动刷新计时器 ─────────────────────────────────────────────────────────
let refreshTimer: number | null = null

function startTimer() {
  stopTimer()
  // 用 useCirnoData 的 autoRefresh 开关控制是否自动刷新
  if (!cirno.autoRefresh.value) return
  if (cirno.connectionStatus.value !== 'connected') return
  refreshTimer = window.setInterval(() => {
    refreshFast()
  }, 4000)
}

function stopTimer() {
  if (refreshTimer !== null) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
}

// ─── 监听连接与自动刷新状态 ─────────────────────────────────────────────────
watch(
  () => cirno.connectionStatus.value,
  (val) => {
    if (val === 'connected') {
      loadAll()
      startTimer()
    } else {
      stopTimer()
    }
  },
)

watch(
  () => cirno.autoRefresh.value,
  (val) => {
    if (val) startTimer()
    else stopTimer()
  },
)

// ─── 工具函数 ─────────────────────────────────────────────────────────────────
// 朝向 0/1/2/3 → 下/左/右/上
function directionName(d: number): string {
  switch (d) {
    case 0:
      return '下'
    case 1:
      return '左'
    case 2:
      return '右'
    case 3:
      return '上'
    default:
      return '—'
  }
}

function formatGold(n: number): string {
  return n.toLocaleString()
}

// 空状态文案（连接中 / 等待连接 / 加载中）
const emptyMessage = computed(() => {
  if (cirno.connectionStatus.value === 'connecting') return '连接中…'
  if (cirno.connectionStatus.value !== 'connected') return '等待连接'
  return '加载中…'
})

// ─── 生命周期 ─────────────────────────────────────────────────────────────────
onMounted(() => {
  loadAll()
  startTimer()
  // 运行时长计时器：与连接状态无关，挂载即启动
  startRuntimeTimer()
})

onActivated(() => {
  // 从其他 Tab 切回时重启计时器（数据由 keep-alive 保留）
  startTimer()
  startRuntimeTimer()
})

onDeactivated(() => {
  // 切走时停止计时器，避免后台无意义刷新
  stopTimer()
  stopRuntimeTimer()
})

onBeforeUnmount(() => {
  stopTimer()
  stopRuntimeTimer()
})
</script>

<template>
  <div class="dashboard-tab">
    <div class="dashboard-grid">
      <!-- 游戏信息卡片 -->
      <section class="dash-card">
        <header class="card-header">
          <span class="card-icon">◆</span>
          <span class="card-title">游戏信息</span>
        </header>
        <div v-if="systemInfoError" class="card-error">
          <span class="error-text">加载失败</span>
          <span v-if="systemInfoErrorMsg" class="error-detail" :title="systemInfoErrorMsg">{{ systemInfoErrorMsg }}</span>
          <button class="retry-btn" @click="loadSystemInfo">重试</button>
        </div>
        <div v-else-if="systemInfo" class="info-list">
          <div class="info-row">
            <span class="info-label">标题</span>
            <span class="info-value info-value-text">{{ systemInfo.gameTitle || '—' }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">引擎</span>
            <span class="info-value">{{ systemInfo.version }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">队伍</span>
            <span class="info-value">
              <template v-if="actorCountError">加载失败</template>
              <template v-else-if="actorCount !== null">{{ actorCount }} 人</template>
              <template v-else>—</template>
            </span>
          </div>
          <div class="info-row">
            <span class="info-label">存档槽</span>
            <span class="info-value">{{ systemInfo.saveslotCount }}</span>
          </div>
        </div>
        <div v-else class="card-empty">{{ emptyMessage }}</div>
      </section>

      <!-- 金币卡片 -->
      <section class="dash-card">
        <header class="card-header">
          <span class="card-icon">●</span>
          <span class="card-title">金币</span>
        </header>
        <div v-if="goldError" class="card-error">
          <span class="error-text">加载失败</span>
          <span v-if="goldErrorMsg" class="error-detail" :title="goldErrorMsg">{{ goldErrorMsg }}</span>
          <button class="retry-btn" @click="loadGold">重试</button>
        </div>
        <div v-else-if="gold !== null" class="gold-display">
          <span class="gold-number">{{ formatGold(gold) }}</span>
          <span class="gold-icon">◆</span>
        </div>
        <div v-else class="card-empty">{{ emptyMessage }}</div>
      </section>

      <!-- 玩家位置卡片 -->
      <section class="dash-card">
        <header class="card-header">
          <span class="card-icon">▲</span>
          <span class="card-title">玩家位置</span>
        </header>
        <div v-if="playerError" class="card-error">
          <span class="error-text">加载失败</span>
          <span v-if="playerErrorMsg" class="error-detail" :title="playerErrorMsg">{{ playerErrorMsg }}</span>
          <button class="retry-btn" @click="loadPlayer">重试</button>
        </div>
        <div v-else-if="playerInfo" class="info-list">
          <div class="info-row">
            <span class="info-label">地图</span>
            <span class="info-value info-value-text">
              {{ playerInfo.mapId }} · {{ playerInfo.mapName || '未命名' }}
            </span>
          </div>
          <div class="info-row">
            <span class="info-label">坐标</span>
            <span class="info-value">{{ playerInfo.x }} / {{ playerInfo.y }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">朝向</span>
            <span class="info-value">{{ directionName(playerInfo.direction) }}</span>
          </div>
          <div class="info-row">
            <span class="info-label">穿墙</span>
            <span class="info-value" :class="playerInfo.through ? 'status-on' : 'status-off'">
              {{ playerInfo.through ? '开' : '关' }}
            </span>
          </div>
        </div>
        <div v-else class="card-empty">{{ emptyMessage }}</div>
      </section>

      <!-- 运行状态卡片 -->
      <section class="dash-card">
        <header class="card-header">
          <span class="card-icon">■</span>
          <span class="card-title">运行状态</span>
        </header>
        <div v-if="runtimeStatsError" class="card-error">
          <span class="error-text">加载失败</span>
          <span v-if="runtimeStatsErrorMsg" class="error-detail" :title="runtimeStatsErrorMsg">{{ runtimeStatsErrorMsg }}</span>
          <button class="retry-btn" @click="loadRuntimeStats">重试</button>
        </div>
        <div
          v-else-if="variableCount !== null && switchActiveCount !== null"
          class="runtime-grid"
        >
          <div class="stat-block">
            <span class="stat-number">{{ variableCount }}</span>
            <span class="stat-label">变量使用</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat-block">
            <span class="stat-number">{{ switchActiveCount }}</span>
            <span class="stat-label">开关激活</span>
          </div>
          <div class="stat-divider"></div>
          <div class="stat-block">
            <span class="stat-number stat-runtime">{{ runtimeDuration }}</span>
            <span class="stat-label">运行时长</span>
          </div>
        </div>
        <div v-else class="card-empty">{{ emptyMessage }}</div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// ─── 容器与滚动条 ─────────────────────────────────────────────────────────────
.dashboard-tab {
  height: 100%;
  padding: 20px;
  overflow-y: auto;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(34, 34, 74, 0.35);
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;
    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}

// ─── 卡片网格：默认 2 列，>=1024px 时 3 列 ──────────────────────────────────
.dashboard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

@media (min-width: 1024px) {
  .dashboard-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

// ─── 卡片样式（参考 settings 页 .settings-card） ─────────────────────────────
.dash-card {
  display: flex;
  flex-direction: column;
  min-height: 140px;
  padding: 16px 18px;
  background: linear-gradient(135deg, var(--color-bg-panel), var(--color-bg-dark));
  border: 1px solid var(--color-border-purple-2);
  border-radius: 12px;
  backdrop-filter: blur(10px);
  transition: all 0.3s ease;

  &:hover {
    border-color: var(--color-border-pink);
    box-shadow: 0 4px 20px rgba(13, 13, 30, 0.3), 0 0 15px rgba(255, 143, 163, 0.05);
  }
}

.card-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.card-icon {
  font-size: 14px;
  line-height: 1;
  color: var(--color-secondary-light);
}

.card-title {
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 1.2px;
  text-transform: uppercase;
  color: var(--color-text-muted-3);
}

.card-empty,
.card-error {
  flex: 1;
  display: flex;
  align-items: center;
  font-size: 13px;
}

.card-empty {
  color: var(--color-text-muted);
}

.card-error {
  flex-direction: column;
  justify-content: center;
  gap: 6px;
  padding: 16px;
  color: var(--color-primary);

  .error-text {
    color: #ef4444;
    font-size: 13px;
  }

  .error-detail {
    color: var(--color-text-muted);
    font-size: 11px;
    font-family: ui-monospace, monospace;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .retry-btn {
    padding: 4px 14px;
    background: rgba(255, 143, 163, 0.15);
    border: 1px solid var(--color-border-pink);
    border-radius: 4px;
    color: var(--color-primary-light);
    cursor: pointer;
    font-size: 11px;
    transition: all 0.15s ease;

    &:hover {
      background: rgba(255, 143, 163, 0.3);
      border-color: var(--color-border-pink-hover);
    }
  }
}

// ─── 信息行 ──────────────────────────────────────────────────────────────────
.info-list {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.info-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
}

.info-label {
  flex-shrink: 0;
  font-size: 11px;
  color: var(--color-text-muted);
}

.info-value {
  font-size: 13px;
  font-weight: 500;
  color: var(--color-text-primary);
  text-align: right;
}

// 长文本截断
.info-value-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 70%;
}

.status-on {
  color: var(--color-primary-light);
}

.status-off {
  color: var(--color-text-muted-3);
}

// ─── 金币显示 ────────────────────────────────────────────────────────────────
.gold-display {
  flex: 1;
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.gold-number {
  font-size: 34px;
  font-weight: 700;
  letter-spacing: 1px;
  line-height: 1;
  color: var(--color-primary-light);
}

.gold-icon {
  font-size: 14px;
  color: var(--color-secondary-light);
}

// ─── 运行状态 ────────────────────────────────────────────────────────────────
.runtime-grid {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 24px;
}

.stat-block {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.stat-number {
  font-size: 28px;
  font-weight: 700;
  line-height: 1;
  color: var(--color-primary-light);
}

// 运行时长 HH:MM:SS 比纯数字宽，单独缩小字号并使用等宽字体
.stat-runtime {
  font-size: 20px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 1px;
}

.stat-label {
  font-size: 11px;
  color: var(--color-text-muted);
}

.stat-divider {
  width: 1px;
  height: 32px;
  background: var(--color-border-purple-3);
}
</style>
