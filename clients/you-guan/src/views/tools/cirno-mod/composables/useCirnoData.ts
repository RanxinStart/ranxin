// 游戏编辑器统一数据管理 composable
// 单例模式：所有组件共享同一份状态，避免重复初始化
import { invoke } from '@tauri-apps/api/core'
import type { ChannelProbe } from '@/rust/gameSession'
import type { ConnectionStatus, LogLevel, OperationLog } from '../types'

// ─── 单例响应式状态（模块级，全局唯一） ─────────────────────────────────────────
const connectionStatus = ref<ConnectionStatus>('disconnected')
const port = ref<number>(9223)
const errorMsg = ref<string>('')
const rtt = ref<number>(0)
const logs = ref<OperationLog[]>([])
const autoRefresh = ref<boolean>(true)
const refreshInterval = ref<number>(4000)
const fps = ref<number>(0)
const selectedObjectId = ref<string | null>(null)

// 内部状态（不需要响应式）
let pingFailCount = 0
let refreshTimer: number | null = null
let rafId: number | null = null
let frameCount = 0
let lastFpsUpdate = performance.now()
/**
 * 每次发起连接前自增。请求返回时代号已经变了，就说明这次尝试已被放弃
 * （页面切走、用户重连），结果不能再去改状态。
 */
let connectSeq = 0

// ─── 日志 ────────────────────────────────────────────────────────────────────
function pushLog(
  level: LogLevel,
  action: string,
  target: string,
  result: 'success' | 'fail' | string,
) {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  logs.value.unshift({ time, level, action, target, result })
  // 限制日志条数，避免内存膨胀
  if (logs.value.length > 200) {
    logs.value.length = 200
  }
}

// ─── 连接管理 ────────────────────────────────────────────────────────────────
async function connect(p?: number) {
  if (p !== undefined) port.value = p
  const seq = ++connectSeq
  connectionStatus.value = 'connecting'
  errorMsg.value = ''
  try {
    const start = performance.now()
    await invoke('cirno_connect', { port: port.value })
    if (seq !== connectSeq) return
    rtt.value = Math.round(performance.now() - start)
    connectionStatus.value = 'connected'
    pingFailCount = 0
    pushLog('INFO', '连接', `端口 ${port.value}`, 'success')
    startAutoRefresh()
    startFpsLoop()
  } catch (e) {
    if (seq !== connectSeq) return
    connectionStatus.value = 'error'
    errorMsg.value = String(e)
    pushLog('ERROR', '连接', `端口 ${port.value}`, 'fail')
  }
}

/**
 * 连接当前游戏的数据通道。
 *
 * **通道类型由宿主按安装记录选**：live 直连游戏内的 HTTP 服务，process 起
 * 本地代理把请求翻成文件桥。前端不再判断引擎是哪一种 —— 之前 `isLiveChannel`
 * 那套分支就是「连接中卡死」的根源（两条通道两套状态机，只维护好了一套）。
 *
 * @param silent 自动尝试时为 true。此时**不显示「连接中」**：游戏没启动时
 *   这次尝试注定失败，亮着只会让人以为界面卡死；失败也保持「未连接」，
 *   真正的状态变化由探测轮询在游戏起来后触发。
 */
async function connectForGame(gameDir: string, silent = false) {
  const seq = ++connectSeq
  if (!silent) connectionStatus.value = 'connecting'
  errorMsg.value = ''
  try {
    const res = await invoke<{ port: number; channel: string }>(
      'game_channel_connect',
      { gameDir },
    )
    if (seq !== connectSeq) return
    port.value = res.port
    await invoke('cirno_connect', { port: res.port })
    if (seq !== connectSeq) return
    connectionStatus.value = 'connected'
    pingFailCount = 0
    pushLog('INFO', '连接', `${res.channel} · 端口 ${res.port}`, 'success')
    startAutoRefresh()
    startFpsLoop()
  } catch (e) {
    if (seq !== connectSeq) return
    errorMsg.value = String(e)
    // 自动尝试不能把用户手动连接时看到的错误也擦掉
    if (!silent) connectionStatus.value = 'error'
    else if (connectionStatus.value === 'connecting') connectionStatus.value = 'disconnected'
    pushLog('WARN', '连接', '数据通道', 'fail')
  }
}

/**
 * 通道是否已经活着（短超时，不改变连接状态）。
 *
 * 宿主按安装清单判断该走哪条通道：live 只 ping 一次游戏内 HTTP，
 * process 只 ping 一次文件桥；两者都不会启动代理。
 */
async function probeChannel(gameDir: string): Promise<ChannelProbe> {
  try {
    return await invoke<ChannelProbe>('game_channel_probe', { gameDir })
  } catch (e) {
    return { alive: false, channel: 'none', reason: String(e) }
  }
}

/**
 * 丢弃在途的连接尝试，回到「未连接」。
 *
 * 编辑器页被 `keep-alive` 缓存，切走时请求没人接结果，回来时状态可能还停在
 * 「连接中」。这里换一个代号，让旧请求的返回值失效，再重新开始。
 */
function resetConnection() {
  connectSeq++
  connectionStatus.value = 'disconnected'
  errorMsg.value = ''
  pingFailCount = 0
  stopAutoRefresh()
  stopFpsLoop()
  selectedObjectId.value = null
}

async function disconnect() {
  stopAutoRefresh()
  try {
    await invoke('cirno_disconnect')
    pushLog('INFO', '断开', '', 'success')
  } catch (e) {
    pushLog('WARN', '断开', '', String(e))
  } finally {
    connectionStatus.value = 'disconnected'
    errorMsg.value = ''
    selectedObjectId.value = null
    stopFpsLoop()
  }
}

async function ping(): Promise<boolean> {
  if (connectionStatus.value !== 'connected') return false
  try {
    const start = performance.now()
    const ok = await invoke<boolean>('cirno_ping', { port: port.value })
    rtt.value = Math.round(performance.now() - start)
    if (!ok) {
      pingFailCount++
      if (pingFailCount >= 3) {
        handleConnectionLost('游戏已关闭')
      }
    } else {
      pingFailCount = 0
    }
    return ok
  } catch {
    pingFailCount++
    if (pingFailCount >= 3) {
      handleConnectionLost('游戏已关闭')
    }
    return false
  }
}

function handleConnectionLost(reason: string) {
  connectionStatus.value = 'disconnected'
  errorMsg.value = reason
  pushLog('ERROR', 'Ping', reason, 'fail')
  stopAutoRefresh()
  stopFpsLoop()
  selectedObjectId.value = null
}

// ─── 自动刷新（ping 检测游戏进程） ────────────────────────────────────────────
function startAutoRefresh() {
  stopAutoRefresh()
  if (!autoRefresh.value) return
  refreshTimer = window.setInterval(() => {
    ping()
  }, refreshInterval.value)
}

function stopAutoRefresh() {
  if (refreshTimer != null) {
    clearInterval(refreshTimer)
    refreshTimer = null
  }
}

// ─── FPS 测量（requestAnimationFrame） ────────────────────────────────────────
function startFpsLoop() {
  stopFpsLoop()
  frameCount = 0
  lastFpsUpdate = performance.now()
  const loop = () => {
    const now = performance.now()
    frameCount++
    if (now - lastFpsUpdate >= 1000) {
      fps.value = Math.round((frameCount * 1000) / (now - lastFpsUpdate))
      frameCount = 0
      lastFpsUpdate = now
    }
    rafId = requestAnimationFrame(loop)
  }
  rafId = requestAnimationFrame(loop)
}

function stopFpsLoop() {
  if (rafId != null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
  fps.value = 0
}

// ─── 监听自动刷新配置变化 ────────────────────────────────────────────────────
watch(autoRefresh, (val) => {
  if (val && connectionStatus.value === 'connected') {
    startAutoRefresh()
  } else {
    stopAutoRefresh()
  }
})

watch(refreshInterval, () => {
  if (connectionStatus.value === 'connected' && autoRefresh.value) {
    startAutoRefresh()
  }
})

// ─── 导出 composable ──────────────────────────────────────────────────────────
export function useCirnoData() {
  return {
    // 状态
    connectionStatus,
    port,
    errorMsg,
    rtt,
    logs,
    autoRefresh,
    refreshInterval,
    fps,
    selectedObjectId,
    // 方法
    connect,
    connectForGame,
    probeChannel,
    resetConnection,
    disconnect,
    ping,
    pushLog,
    startAutoRefresh,
    stopAutoRefresh,
  }
}
