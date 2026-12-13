<script setup lang="ts">
// Shortcuts Tab - 快捷键配置 + 手动开关 + 加速控制 + 战斗控制 + 截图画廊
// 快捷键与加速配置持久化到 localStorage，连接游戏后自动推送到游戏内（游戏重启不丢失）
import { invoke } from '@tauri-apps/api/core'
import { useMessage } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { AutoDialogStatus, PlayerInfo, ShortcutConfig, ScreenshotEntry, SpeedMode, SpeedStatus } from '../../types'

const message = useMessage()
const { connectionStatus, pushLog } = useCirnoData()
const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 配置持久化（localStorage 缓存） ──────────────────────────────────────────
const STORAGE_KEY = 'cirno-shortcut-config-v1'

// 默认值与 cirno-mod.js 中的 shortcutConfig / speedConfig / autoDialogConfig 保持一致
const DEFAULT_SHORTCUTS: ShortcutConfig = {
  through: 'F7',
  screenshot: 'F8',
  speed: 'F6',
  win: 'Ctrl+1',
  lose: 'Ctrl+2',
  autoDialog: 'Ctrl+3',
}

type ShortcutKeyName = keyof ShortcutConfig

const shortcuts = ref<ShortcutConfig>({ ...DEFAULT_SHORTCUTS })
const speedMult = ref(2)
const speedMode = ref<SpeedMode>('hold')
const autoDialogInterval = ref(5)

function loadLocalConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const data = JSON.parse(raw) as {
      shortcuts?: Partial<ShortcutConfig>
      speedMult?: number
      speedMode?: SpeedMode
      autoDialogInterval?: number
    }
    if (data.shortcuts) {
      shortcuts.value = { ...DEFAULT_SHORTCUTS, ...data.shortcuts }
    }
    if (typeof data.speedMult === 'number' && data.speedMult >= 1 && data.speedMult <= 10) {
      speedMult.value = Math.floor(data.speedMult)
    }
    if (data.speedMode === 'hold' || data.speedMode === 'toggle') {
      speedMode.value = data.speedMode
    }
    if (typeof data.autoDialogInterval === 'number' && data.autoDialogInterval >= 1 && data.autoDialogInterval <= 30) {
      autoDialogInterval.value = Math.floor(data.autoDialogInterval)
    }
  } catch {
    // 缓存损坏时回退默认值
  }
}

function saveLocalConfig() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        shortcuts: { ...shortcuts.value },
        speedMult: speedMult.value,
        speedMode: speedMode.value,
        autoDialogInterval: autoDialogInterval.value,
      }),
    )
  } catch {
    // 存储不可用时忽略
  }
}

// 初始化：先读缓存，UI 立即显示上次配置（不依赖游戏连接）
loadLocalConfig()

// 连接后把本地缓存推送到游戏（游戏重启后快捷键/加速/自动对话配置自动恢复）
async function pushConfigToGame() {
  if (!isConnected.value) return
  try {
    await invoke('cirno_set_shortcuts', { ...shortcuts.value })
  } catch (e) {
    pushLog('ERROR', '快捷键', '', `推送失败: ${e}`)
  }
  try {
    await invoke('cirno_set_speed', { mult: speedMult.value, mode: speedMode.value })
  } catch (e) {
    pushLog('ERROR', '加速', '', `推送失败: ${e}`)
  }
  try {
    await invoke('cirno_set_auto_dialog', { interval: autoDialogInterval.value })
  } catch (e) {
    pushLog('ERROR', '自动对话', '', `推送失败: ${e}`)
  }
}

// ─── 快捷键录制 ────────────────────────────────────────────────────────────────
// 键码 → 可读名称（与 cirno-mod.js 中 KEY_NAMES 保持一致）
// 覆盖标点键：Shift+, = "<"、Shift+. = ">"、Shift+/ = "?" 等
const KEY_NAMES: Record<number, string> = {
  112: 'F1', 113: 'F2', 114: 'F3', 115: 'F4', 116: 'F5',
  117: 'F6', 118: 'F7', 119: 'F8', 120: 'F9', 121: 'F10',
  122: 'F11', 123: 'F12',
  32: 'Space', 13: 'Enter', 27: 'Escape', 9: 'Tab',
  192: '`', 189: '-', 187: '=', 220: '\\', 221: ']', 219: '[',
  186: ';', 188: ',', 190: '.', 191: '/', 222: "'",
}

const throughHint = computed(() =>
  isConnected.value ? (throughOn.value ? '穿墙已开启' : '穿墙已关闭') : '未连接游戏',
)

const recordingKey = ref<ShortcutKeyName | null>(null)
let recordHandler: ((e: KeyboardEvent) => void) | null = null

function eventToShortcut(e: KeyboardEvent): string | null {
  const parts: string[] = []
  if (e.ctrlKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  if (e.shiftKey) parts.push('Shift')
  let keyName = KEY_NAMES[e.keyCode]
  if (!keyName) {
    if (e.keyCode >= 48 && e.keyCode <= 57) keyName = String(e.keyCode - 48)
    else if (e.keyCode >= 65 && e.keyCode <= 90) keyName = String.fromCharCode(e.keyCode)
    else return null
  }
  parts.push(keyName)
  return parts.join('+')
}

// 录制快捷键：点击按钮 → 监听一次 keydown → 保存到本地缓存 + 推送游戏
function startRecord(key: ShortcutKeyName) {
  // 再次点击同一按钮 = 取消录制
  if (recordingKey.value === key) {
    cancelRecord()
    return
  }
  if (recordingKey.value) cancelRecord()
  recordingKey.value = key

  const handler = (e: KeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.keyCode === 27) {
      // ESC 取消录制
      cancelRecord()
      return
    }
    const combo = eventToShortcut(e)
    if (!combo) return
    shortcuts.value[key] = combo
    cancelRecord()
    saveLocalConfig()
    void pushShortcutsToGame()
  }
  recordHandler = handler
  window.addEventListener('keydown', handler, true)
}

function cancelRecord() {
  if (recordHandler) {
    window.removeEventListener('keydown', recordHandler, true)
    recordHandler = null
  }
  recordingKey.value = null
}

async function pushShortcutsToGame() {
  if (!isConnected.value) return
  try {
    await invoke('cirno_set_shortcuts', { ...shortcuts.value })
    pushLog(
      'INFO',
      '快捷键',
      `穿墙=${shortcuts.value.through} 截图=${shortcuts.value.screenshot} 加速=${shortcuts.value.speed} 自动对话=${shortcuts.value.autoDialog}`,
      'success',
    )
  } catch (e) {
    message.error(`保存快捷键失败: ${e}`)
    pushLog('ERROR', '快捷键', '', `fail: ${e}`)
  }
}

// ─── 穿墙手动开关 ─────────────────────────────────────────────────────────────
const throughOn = ref(false)
const throughLoading = ref(false)

async function toggleThrough() {
  if (!isConnected.value || throughLoading.value) return
  throughLoading.value = true
  try {
    const next = !throughOn.value
    await invoke('cirno_set_through', { on: next })
    throughOn.value = next
    pushLog('INFO', '穿墙', next ? '已开启' : '已关闭', 'success')
  } catch (e) {
    message.error(`穿墙操作失败: ${e}`)
    pushLog('ERROR', '穿墙', '', `fail: ${e}`)
  } finally {
    throughLoading.value = false
  }
}

// 从游戏读取穿墙状态（同步游戏内快捷键触发的变化）
async function refreshThrough() {
  if (!isConnected.value) return
  try {
    const p = await invoke<PlayerInfo>('cirno_get_player')
    if (p && typeof p.through === 'boolean') throughOn.value = p.through
  } catch {
    // 游戏未加载存档时 player not ready，静默
  }
}

// ─── 游戏加速控制 ─────────────────────────────────────────────────────────────
const speedActive = ref(false)

const speedHint = computed(() => {
  if (!isConnected.value) return '未连接游戏'
  if (speedActive.value) return `加速中 x${speedMult.value}`
  return speedMode.value === 'hold'
    ? '长按快捷键加速，松开恢复'
    : '按一下快捷键开，再按关'
})

// 滑条填充比例（1-10 映射 0-100%）
const sliderFill = computed(() => ((speedMult.value - 1) / 9) * 100)

// 滑条/模式变更：保存缓存 + 推送游戏
async function pushSpeedConfig() {
  saveLocalConfig()
  if (!isConnected.value) return
  try {
    await invoke('cirno_set_speed', { mult: speedMult.value, mode: speedMode.value })
  } catch (e) {
    message.error(`保存加速配置失败: ${e}`)
    pushLog('ERROR', '加速', '', `fail: ${e}`)
  }
}

function setSpeedMode(mode: SpeedMode) {
  if (speedMode.value === mode) return
  speedMode.value = mode
  void pushSpeedConfig()
}

async function toggleSpeedActive() {
  if (!isConnected.value) return
  try {
    const s = await invoke<SpeedStatus>('cirno_speed_toggle')
    if (s && typeof s.active === 'boolean') speedActive.value = s.active
    pushLog('INFO', '加速', s?.active ? `开启 x${s.mult}` : '关闭', 'success')
  } catch (e) {
    message.error(`加速操作失败: ${e}`)
  }
}

async function refreshSpeed() {
  if (!isConnected.value) return
  try {
    const s = await invoke<SpeedStatus>('cirno_get_speed_status')
    if (s && typeof s.active === 'boolean') speedActive.value = s.active
  } catch {
    // 静默
  }
}

// ─── 自动对话控制 ─────────────────────────────────────────────────────────────
const autoDialogOn = ref(false)

const autoDialogHint = computed(() => {
  if (!isConnected.value) return '未连接游戏'
  return autoDialogOn.value
    ? `每 ${autoDialogInterval.value} 秒自动推进一次对话`
    : `开启后每 ${autoDialogInterval.value} 秒自动推进对话`
})

// 间隔滑条填充比例（1-30 秒映射 0-100%）
const autoDialogFill = computed(() => ((autoDialogInterval.value - 1) / 29) * 100)

// 滑条变更：保存缓存 + 推送游戏（运行中立即生效）
async function pushAutoDialogInterval() {
  saveLocalConfig()
  if (!isConnected.value) return
  try {
    await invoke('cirno_set_auto_dialog', { interval: autoDialogInterval.value })
  } catch (e) {
    message.error(`保存自动对话配置失败: ${e}`)
    pushLog('ERROR', '自动对话', '', `fail: ${e}`)
  }
}

async function toggleAutoDialog() {
  if (!isConnected.value) return
  try {
    const s = await invoke<AutoDialogStatus>('cirno_auto_dialog_toggle')
    if (s && typeof s.on === 'boolean') autoDialogOn.value = s.on
    pushLog('INFO', '自动对话', s?.on ? `开启（每 ${s.interval}s）` : '关闭', 'success')
  } catch (e) {
    message.error(`自动对话操作失败: ${e}`)
  }
}

async function refreshAutoDialog() {
  if (!isConnected.value) return
  try {
    const s = await invoke<AutoDialogStatus>('cirno_get_auto_dialog_status')
    if (s && typeof s.on === 'boolean') autoDialogOn.value = s.on
  } catch {
    // 静默
  }
}

// ─── 战斗控制 ─────────────────────────────────────────────────────────────────
const battleBusy = ref(false)

async function battleFinish(win: boolean) {
  if (!isConnected.value || battleBusy.value) return
  battleBusy.value = true
  try {
    await invoke(win ? 'cirno_battle_win' : 'cirno_battle_lose')
    message.success(win ? '战斗已胜利' : '战斗已失败')
    pushLog('INFO', '战斗', win ? '立即胜利' : '立即失败', 'success')
  } catch (e) {
    const msg = String(e)
    if (msg.includes('not in battle')) {
      message.warning('当前不在战斗中')
    } else {
      message.error(`操作失败: ${e}`)
      pushLog('ERROR', '战斗', '', `fail: ${e}`)
    }
  } finally {
    battleBusy.value = false
  }
}

// ─── 截图画廊 ──────────────────────────────────────────────────────────────────
const screenshots = ref<ScreenshotEntry[]>([])
const takingScreenshot = ref(false)
let pollTimer: ReturnType<typeof setInterval> | null = null

async function loadScreenshots() {
  if (!isConnected.value) return
  try {
    const data = await invoke<ScreenshotEntry[]>('cirno_get_screenshots')
    if (Array.isArray(data)) {
      screenshots.value = data
    }
  } catch {
    // 静默
  }
}

async function takeScreenshot() {
  if (!isConnected.value) return
  takingScreenshot.value = true
  try {
    const entry = await invoke<ScreenshotEntry>('cirno_take_screenshot')
    if (entry) {
      screenshots.value.unshift(entry)
      if (screenshots.value.length > 12) screenshots.value.length = 12
      const msg = entry.saved ? '截图已保存到游戏详情页' : '截图已捕获（未保存到 Assets 目录）'
      message.success(msg)
      // 同步触发系统 Toast（游戏窗口在前台时用户也能看到）；失败静默，不产生未处理 rejection
      void invoke('cirno_show_system_toast', { title: 'Cirno 截图', message: msg }).catch(() => {})
      pushLog('INFO', '截图', entry.saved ? `已保存: ${entry.path}` : '仅内存', 'success')
    }
  } catch (e) {
    message.error(`截图失败: ${e}`)
    pushLog('ERROR', '截图', '', `fail: ${e}`)
  } finally {
    takingScreenshot.value = false
  }
}

// 检测游戏内快捷键触发的新截图（对比列表长度）
// 首次加载不检测（避免 onActivated 中 loadScreenshots 未完成时 prev 为空导致误触发）
let screenshotsInitialized = false

async function checkNewScreenshots() {
  if (!isConnected.value) return
  const prev = screenshots.value
  await loadScreenshots()
  if (!screenshotsInitialized) {
    screenshotsInitialized = true
    return
  }
  // 列表变长或有新首项 → 触发提示
  if (screenshots.value.length > prev.length || (screenshots.value[0] && prev[0] && screenshots.value[0].time !== prev[0].time)) {
    const entry = screenshots.value[0]
    if (entry) {
      const msg = entry.saved ? '游戏内截图已保存到详情页' : '游戏内截图已捕获'
      message.info(msg)
      void invoke('cirno_show_system_toast', { title: 'Cirno 截图', message: msg }).catch(() => {})
      pushLog('INFO', '截图(快捷键)', entry.saved ? `已保存: ${entry.path}` : '仅内存', 'success')
    }
  }
}

async function clearScreenshots() {
  try {
    await invoke('cirno_clear_screenshots')
    screenshots.value = []
    pushLog('INFO', '截图', '已清空列表', 'success')
  } catch (e) {
    message.error(`清空失败: ${e}`)
  }
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString('zh-CN', { hour12: false })
  } catch {
    return iso
  }
}

// 状态轮询：截图（快捷键触发）+ 穿墙/加速/自动对话状态（游戏内按键变化同步到 UI）
function startPolling() {
  stopPolling()
  pollTimer = setInterval(() => {
    if (isConnected.value) {
      void checkNewScreenshots()
      void refreshThrough()
      void refreshSpeed()
      void refreshAutoDialog()
    }
  }, 2000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

// 连接建立后：推送本地缓存配置 + 刷新实时状态
watch(isConnected, (v) => {
  if (v) {
    void pushConfigToGame()
    void refreshThrough()
    void refreshSpeed()
    void refreshAutoDialog()
    void loadScreenshots()
    startPolling()
  } else {
    screenshotsInitialized = false
    throughOn.value = false
    speedActive.value = false
    autoDialogOn.value = false
    stopPolling()
  }
})

// ─── 生命周期 ──────────────────────────────────────────────────────────────────
onActivated(() => {
  if (isConnected.value) {
    void pushConfigToGame()
    void refreshThrough()
    void refreshSpeed()
    void refreshAutoDialog()
    void loadScreenshots()
    startPolling()
  }
})

onDeactivated(() => {
  stopPolling()
  cancelRecord()
})

// keep-alive 容器本身被销毁时只会触发 unmounted，不会触发 deactivated，
// 必须在这里兜底清理轮询与录制监听，避免离开编辑器后仍在后台轮询 IPC。
onBeforeUnmount(() => {
  stopPolling()
  cancelRecord()
})
</script>

<template>
  <div class="shortcuts-tab">
    <!-- 快捷键配置区 -->
    <div class="section">
      <div class="section-title">
        <span class="title-icon">⌨</span>
        <span>快捷键与功能开关</span>
      </div>
      <div class="section-desc">
        快捷键在游戏窗口聚焦时按下即可触发，也可直接点行内开关/按钮操作。
        配置自动缓存，游戏重启后自动恢复，无需重新录制。
      </div>

      <div class="shortcut-list">
        <!-- 穿墙 -->
        <div class="shortcut-row">
          <div class="shortcut-info">
            <span class="shortcut-label">穿墙开关</span>
            <span class="shortcut-hint">{{ throughHint }}</span>
          </div>
          <div class="shortcut-binding">
            <button
              class="switch"
              :class="{ on: throughOn, disabled: !isConnected || throughLoading }"
              :disabled="!isConnected || throughLoading"
              @click="toggleThrough"
            >
              <span class="knob" />
            </button>
            <kbd class="key-display" :class="{ recording: recordingKey === 'through' }">
              {{ recordingKey === 'through' ? '按下按键...' : shortcuts.through }}
            </kbd>
            <button class="tb-btn tb-sm" @click="startRecord('through')">
              {{ recordingKey === 'through' ? '取消' : '录制' }}
            </button>
          </div>
        </div>

        <!-- 截图 -->
        <div class="shortcut-row">
          <div class="shortcut-info">
            <span class="shortcut-label">一键截图</span>
            <span class="shortcut-hint">捕获游戏画面并保存到游戏详情页</span>
          </div>
          <div class="shortcut-binding">
            <button
              class="tb-btn tb-sm"
              :disabled="!isConnected || takingScreenshot"
              @click="takeScreenshot"
            >
              {{ takingScreenshot ? '截图中...' : '📷 截图' }}
            </button>
            <kbd class="key-display" :class="{ recording: recordingKey === 'screenshot' }">
              {{ recordingKey === 'screenshot' ? '按下按键...' : shortcuts.screenshot }}
            </kbd>
            <button class="tb-btn tb-sm" @click="startRecord('screenshot')">
              {{ recordingKey === 'screenshot' ? '取消' : '录制' }}
            </button>
          </div>
        </div>

        <!-- 游戏加速（行内含模式选择 + 开关，下方倍率滑条） -->
        <div class="speed-item">
          <div class="shortcut-row">
            <div class="shortcut-info">
              <span class="shortcut-label">游戏加速</span>
              <span class="shortcut-hint">{{ speedHint }}</span>
            </div>
            <div class="shortcut-binding">
              <div class="seg">
                <button
                  class="seg-btn"
                  :class="{ active: speedMode === 'hold' }"
                  @click="setSpeedMode('hold')"
                >
                  长按
                </button>
                <button
                  class="seg-btn"
                  :class="{ active: speedMode === 'toggle' }"
                  @click="setSpeedMode('toggle')"
                >
                  切换
                </button>
              </div>
              <button
                class="switch"
                :class="{ on: speedActive, disabled: !isConnected }"
                :disabled="!isConnected"
                @click="toggleSpeedActive"
              >
                <span class="knob" />
              </button>
              <kbd class="key-display" :class="{ recording: recordingKey === 'speed' }">
                {{ recordingKey === 'speed' ? '按下按键...' : shortcuts.speed }}
              </kbd>
              <button class="tb-btn tb-sm" @click="startRecord('speed')">
                {{ recordingKey === 'speed' ? '取消' : '录制' }}
              </button>
            </div>
          </div>
          <div class="speed-subrow">
            <span class="slider-label">倍率</span>
            <input
              v-model.number="speedMult"
              type="range"
              min="1"
              max="10"
              step="1"
              class="slider"
              :style="{
                background: `linear-gradient(to right, rgba(255, 143, 163, 0.7) ${sliderFill}%, rgba(147, 112, 219, 0.25) ${sliderFill}%)`,
              }"
              @change="pushSpeedConfig"
            >
            <span class="slider-value">x{{ speedMult }}</span>
          </div>
        </div>

        <!-- 自动对话（行内含开关，下方间隔滑条） -->
        <div class="speed-item">
          <div class="shortcut-row">
            <div class="shortcut-info">
              <span class="shortcut-label">自动对话</span>
              <span class="shortcut-hint">{{ autoDialogHint }}</span>
            </div>
            <div class="shortcut-binding">
              <button
                class="switch"
                :class="{ on: autoDialogOn, disabled: !isConnected }"
                :disabled="!isConnected"
                @click="toggleAutoDialog"
              >
                <span class="knob" />
              </button>
              <kbd class="key-display" :class="{ recording: recordingKey === 'autoDialog' }">
                {{ recordingKey === 'autoDialog' ? '按下按键...' : shortcuts.autoDialog }}
              </kbd>
              <button class="tb-btn tb-sm" @click="startRecord('autoDialog')">
                {{ recordingKey === 'autoDialog' ? '取消' : '录制' }}
              </button>
            </div>
          </div>
          <div class="speed-subrow">
            <span class="slider-label">间隔</span>
            <input
              v-model.number="autoDialogInterval"
              type="range"
              min="1"
              max="30"
              step="1"
              class="slider"
              :style="{
                background: `linear-gradient(to right, rgba(255, 143, 163, 0.7) ${autoDialogFill}%, rgba(147, 112, 219, 0.25) ${autoDialogFill}%)`,
              }"
              @change="pushAutoDialogInterval"
            >
            <span class="slider-value">{{ autoDialogInterval }}s</span>
          </div>
        </div>

        <!-- 战斗胜利 -->
        <div class="shortcut-row">
          <div class="shortcut-info">
            <span class="shortcut-label">战斗胜利</span>
            <span class="shortcut-hint">直接获胜（正常结算经验/掉落）</span>
          </div>
          <div class="shortcut-binding">
            <button
              class="tb-btn tb-sm tb-btn-primary"
              :disabled="!isConnected || battleBusy"
              @click="battleFinish(true)"
            >
              触发
            </button>
            <kbd class="key-display" :class="{ recording: recordingKey === 'win' }">
              {{ recordingKey === 'win' ? '按下按键...' : shortcuts.win }}
            </kbd>
            <button class="tb-btn tb-sm" @click="startRecord('win')">
              {{ recordingKey === 'win' ? '取消' : '录制' }}
            </button>
          </div>
        </div>

        <!-- 战斗失败 -->
        <div class="shortcut-row">
          <div class="shortcut-info">
            <span class="shortcut-label">战斗失败</span>
            <span class="shortcut-hint">直接失败当前战斗</span>
          </div>
          <div class="shortcut-binding">
            <button
              class="tb-btn tb-sm tb-btn-warning"
              :disabled="!isConnected || battleBusy"
              @click="battleFinish(false)"
            >
              触发
            </button>
            <kbd class="key-display" :class="{ recording: recordingKey === 'lose' }">
              {{ recordingKey === 'lose' ? '按下按键...' : shortcuts.lose }}
            </kbd>
            <button class="tb-btn tb-sm" @click="startRecord('lose')">
              {{ recordingKey === 'lose' ? '取消' : '录制' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 截图操作区 -->
    <div class="section">
      <div class="section-head flex items-center justify-between">
        <div class="section-title">
          <span class="title-icon">📷</span>
          <span>截图画廊</span>
          <span v-if="screenshots.length" class="count-badge">{{ screenshots.length }}</span>
        </div>
        <div class="section-actions flex items-center gap-2">
          <button class="tb-btn" :disabled="!screenshots.length" @click="loadScreenshots">
            <span>刷新</span>
          </button>
          <button
            v-if="screenshots.length"
            class="tb-btn tb-btn-warning"
            @click="clearScreenshots"
          >
            <span>清空</span>
          </button>
        </div>
      </div>

      <div class="section-desc">
        游戏内按快捷键或点"手动截图"按钮捕获画面，截图自动保存到游戏详情页 Assets 目录。
      </div>

      <!-- 截图网格 -->
      <div v-if="screenshots.length" class="screenshot-grid">
        <div
          v-for="(ss, idx) in screenshots"
          :key="idx"
          class="screenshot-card"
        >
          <img :src="ss.dataUrl" class="screenshot-img" alt="screenshot" />
          <div class="screenshot-meta">
            <span class="meta-time">{{ formatTime(ss.time) }}</span>
            <span :class="['meta-status', ss.saved ? 'saved' : 'unsaved']">
              {{ ss.saved ? '已保存' : '未保存' }}
            </span>
          </div>
          <div v-if="ss.path" class="screenshot-path" :title="ss.path">
            {{ ss.path }}
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-else class="empty-state">
        {{ isConnected ? '暂无截图，按快捷键或点"手动截图"按钮' : '未连接到游戏' }}
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.shortcuts-tab {
  padding: 16px 20px;
  height: 100%;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

// ─── 区块通用 ───
.section {
  background: rgba(52, 52, 104, 0.4);
  border: 1px solid rgba(147, 112, 219, 0.2);
  border-radius: 8px;
  padding: 16px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--color-primary-light, #ffb7c5);
  margin-bottom: 8px;
}

.title-icon {
  font-size: 16px;
}

.section-desc {
  font-size: 12px;
  color: var(--text-color-3, #888898);
  margin-bottom: 14px;
  line-height: 1.5;
}

.count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  background: rgba(255, 143, 163, 0.2);
  border: 1px solid rgba(255, 143, 163, 0.4);
  border-radius: 9px;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-primary-light, #ffb7c5);
}

// ─── 快捷键列表 ───
.shortcut-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  background: rgba(30, 30, 60, 0.4);
  border: 1px solid rgba(147, 112, 219, 0.15);
  border-radius: 6px;
  transition: border-color 0.18s;

  &:hover {
    border-color: rgba(147, 112, 219, 0.35);
  }
}

.shortcut-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shortcut-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-color-1, #e8e8f0);
}

.shortcut-hint {
  font-size: 11px;
  color: var(--text-color-3, #888898);
}

.shortcut-binding {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.key-display {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 80px;
  height: 32px;
  padding: 0 12px;
  background: rgba(30, 30, 60, 0.6);
  border: 1px solid rgba(147, 112, 219, 0.3);
  border-radius: 4px;
  font-family: 'Consolas', 'Monaco', monospace;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-color-1, #e8e8f0);
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.3);
  transition: all 0.18s;

  &.recording {
    border-color: var(--color-primary, #ff8fa3);
    color: var(--color-primary-light, #ffb7c5);
    animation: pulse 1s ease-in-out infinite;
  }
}

@keyframes pulse {
  0%, 100% { box-shadow: 0 0 0 0 rgba(255, 143, 163, 0.3); }
  50% { box-shadow: 0 0 0 6px rgba(255, 143, 163, 0); }
}

// ─── 行内控制（加速行容器：主行 + 倍率滑条） ───
.speed-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;
  background: rgba(30, 30, 60, 0.4);
  border: 1px solid rgba(147, 112, 219, 0.15);
  border-radius: 6px;
  transition: border-color 0.18s;

  &:hover {
    border-color: rgba(147, 112, 219, 0.35);
  }

  .shortcut-row {
    padding: 0;
    background: transparent;
    border: none;

    &:hover {
      border-color: transparent;
    }
  }
}

.speed-subrow {
  display: flex;
  align-items: center;
  gap: 12px;
}

// 开关（自定义 toggle）
.switch {
  position: relative;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
  border-radius: 12px;
  background: rgba(30, 30, 60, 0.8);
  border: 1px solid rgba(147, 112, 219, 0.3);
  cursor: pointer;
  transition: all 0.2s;
  padding: 0;

  &.on {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.5), rgba(147, 112, 219, 0.5));
    border-color: var(--color-primary, #ff8fa3);
  }

  &.disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .knob {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: var(--text-color-1, #e8e8f0);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
    transition: transform 0.2s;
    pointer-events: none;
  }

  &.on .knob {
    transform: translateX(20px);
  }
}

.slider-label {
  font-size: 12px;
  color: var(--text-color-2, #b8b8c8);
  flex-shrink: 0;
}

.slider {
  flex: 1;
  -webkit-appearance: none;
  appearance: none;
  height: 6px;
  border-radius: 3px;
  outline: none;
  cursor: pointer;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    appearance: none;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: var(--color-primary, #ff8fa3);
    border: 2px solid rgba(255, 255, 255, 0.85);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
    cursor: pointer;
    transition: transform 0.15s;

    &:hover {
      transform: scale(1.15);
    }
  }

  &::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: var(--color-primary, #ff8fa3);
    border: 2px solid rgba(255, 255, 255, 0.85);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.4);
    cursor: pointer;
  }
}

.slider-value {
  font-size: 13px;
  font-weight: 600;
  font-family: 'Consolas', monospace;
  color: var(--color-primary-light, #ffb7c5);
  min-width: 32px;
  text-align: right;
  flex-shrink: 0;
}

// 分段选择（长按/切换）
.seg {
  display: inline-flex;
  border: 1px solid rgba(147, 112, 219, 0.3);
  border-radius: 6px;
  overflow: hidden;
  flex-shrink: 0;
}

.seg-btn {
  padding: 5px 14px;
  font-size: 12px;
  background: rgba(30, 30, 60, 0.4);
  color: var(--text-color-2, #b8b8c8);
  border: none;
  cursor: pointer;
  transition: all 0.18s;
  user-select: none;

  &:hover {
    background: rgba(147, 112, 219, 0.15);
  }

  &.active {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.25), rgba(147, 112, 219, 0.25));
    color: var(--color-primary-light, #ffb7c5);
  }
}

// ─── 按钮（复用 TranslateTab 风格） ───
.tb-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border: 1px solid rgba(147, 112, 219, 0.3);
  border-radius: 4px;
  background: rgba(147, 112, 219, 0.08);
  color: var(--text-color-2, #b8b8c8);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.18s;
  user-select: none;

  &:hover:not(:disabled) {
    background: rgba(147, 112, 219, 0.18);
    border-color: rgba(147, 112, 219, 0.5);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
}

// 行内小按钮（与键位显示同高，紧凑排布）
.tb-btn.tb-sm {
  padding: 4px 10px;
  font-size: 11px;
}

.tb-btn-primary {
  background: linear-gradient(135deg, rgba(255, 143, 163, 0.18), rgba(147, 112, 219, 0.18));
  border-color: var(--color-border-pink, rgba(255, 143, 163, 0.4));
  color: var(--color-primary-light, #ffb7c5);

  &:hover:not(:disabled) {
    background: linear-gradient(135deg, rgba(255, 143, 163, 0.3), rgba(147, 112, 219, 0.3));
  }
}

.tb-btn-warning {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.5);
  color: #fca5a5;

  &:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.22);
  }
}

// ─── 截图画廊 ───
.screenshot-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 12px;
  margin-top: 8px;
}

.screenshot-card {
  background: rgba(30, 30, 60, 0.6);
  border: 1px solid rgba(147, 112, 219, 0.2);
  border-radius: 6px;
  overflow: hidden;
  transition: border-color 0.18s, transform 0.18s;

  &:hover {
    border-color: rgba(147, 112, 219, 0.4);
    transform: translateY(-2px);
  }
}

.screenshot-img {
  width: 100%;
  height: 120px;
  object-fit: cover;
  display: block;
  background: #000;
}

.screenshot-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px;
  border-top: 1px solid rgba(147, 112, 219, 0.1);
}

.meta-time {
  font-size: 11px;
  color: var(--text-color-3, #888898);
  font-family: 'Consolas', monospace;
}

.meta-status {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 600;

  &.saved {
    background: rgba(34, 197, 94, 0.15);
    color: #86efac;
  }

  &.unsaved {
    background: rgba(239, 68, 68, 0.15);
    color: #fca5a5;
  }
}

.screenshot-path {
  padding: 4px 8px 8px;
  font-size: 10px;
  color: var(--text-color-3, #888898);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: 'Consolas', monospace;
}

// ─── 空状态 ───
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 80px;
  font-size: 13px;
  color: var(--text-color-3, #888898);
}

// ─── 响应区头 ───
.section-head {
  margin-bottom: 4px;
}

.section-actions {
  margin-bottom: 4px;
}
</style>
