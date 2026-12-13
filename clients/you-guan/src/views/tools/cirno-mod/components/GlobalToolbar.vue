<script setup lang="ts">
// 顶部全局工具栏：连接状态指示、连接控制、刷新、自动刷新开关、全局搜索
import { useCirnoData } from '../composables/useCirnoData'
import { useEngineContext } from '../composables/useEngineContext'

const {
  connectionStatus,
  port,
  errorMsg,
  autoRefresh,
  connect,
  connectForGame,
  probeChannel,
  disconnect,
  ping,
  pushLog,
} = useCirnoData()
const engine = useEngineContext()

const searchKeyword = ref('')

// 状态指示灯颜色 + 文字
const statusInfo = computed(() => {
  switch (connectionStatus.value) {
    case 'connected':
      return { dotClass: 'status-dot-green', text: `已连接 ${port.value}`, textClass: 'text-connected' }
    case 'connecting':
      return { dotClass: 'status-dot-yellow pulse', text: '连接中...', textClass: 'text-connecting' }
    case 'error':
      return { dotClass: 'status-dot-red', text: '连接错误', textClass: 'text-error' }
    default:
      return { dotClass: 'status-dot-gray', text: '未连接', textClass: 'text-disconnected' }
  }
})

const isConnected = computed(() => connectionStatus.value === 'connected')
const isConnecting = computed(() => connectionStatus.value === 'connecting')

// 搜索框 placeholder：未连接时提示连接，连接后提示开发中
const searchPlaceholder = computed(() => {
  if (!isConnected.value) return '连接后可搜索'
  return '搜索功能开发中...'
})

// 手动刷新
const refreshing = ref(false)
async function handleRefresh() {
  if (!isConnected.value || refreshing.value) return
  refreshing.value = true
  try {
    await ping()
  } finally {
    // 短暂保持 loading 态，给用户视觉反馈
    setTimeout(() => {
      refreshing.value = false
    }, 200)
  }
}

// 连接 / 断开按钮
async function handleConnectClick() {
  if (isConnected.value) {
    disconnect()
    return
  }
  if (isConnecting.value) return
  // 有游戏目录就走统一通道（宿主编排：live 直连 / process 文件桥）
  if (engine.gameDir.value) {
    await connectChecked(engine.gameDir.value)
    return
  }
  // 不知道是哪个游戏时才退回默认端口，兼容老用法
  connect()
}

/**
 * 先探一次再连。
 *
 * 游戏没启动时正式连接要等满超时才失败，按钮会一直显示「连接中」；
 * 探测是短超时的，能立刻说清「为什么连不上」。
 */
async function connectChecked(dir: string) {
  const probe = await probeChannel(dir)
  if (!probe.alive) {
    connectionStatus.value = 'error'
    errorMsg.value = probe.reason || '没检测到游戏里的数据通道'
    pushLog('WARN', '连接', '通道不可用', 'fail')
    return
  }
  await connectForGame(dir)
}
</script>

<template>
  <div class="global-toolbar flex items-center gap-4 px-4">
    <!-- 左侧：连接状态指示灯 -->
    <div class="toolbar-section status-section flex items-center gap-2.5">
      <span :class="['status-dot', statusInfo.dotClass]"></span>
      <span :class="['status-text', statusInfo.textClass]">{{ statusInfo.text }}</span>
      <!-- 错误时显示错误消息（截断） -->
      <span
        v-if="connectionStatus === 'error' && errorMsg"
        class="error-detail"
        :title="errorMsg"
      >— {{ errorMsg }}</span>
    </div>

    <!-- 分隔线 -->
    <div class="toolbar-divider"></div>

    <!-- 中间：连接/断开按钮 + 刷新 + 自动刷新开关 -->
    <div class="toolbar-section flex items-center gap-2">
      <button
        class="tb-btn"
        :class="isConnected ? 'tb-btn-danger' : 'tb-btn-primary'"
        :disabled="isConnecting"
        @click="handleConnectClick"
      >
        <span class="btn-icon-font">{{ isConnected ? '■' : '▶' }}</span>
        <span>{{ isConnecting ? '连接中' : isConnected ? '断开' : '连接' }}</span>
      </button>

      <button
        class="tb-btn"
        :disabled="!isConnected || refreshing"
        @click="handleRefresh"
      >
        <span class="btn-icon-font" :class="{ spinning: refreshing }">↻</span>
        <span>刷新</span>
      </button>

      <div class="auto-refresh-wrap flex items-center gap-2">
        <span class="auto-refresh-label">自动刷新</span>
        <n-switch
          :value="autoRefresh"
          :disabled="!isConnected"
          size="small"
          @update:value="(val: boolean) => (autoRefresh = val)"
        />
      </div>
    </div>

    <!-- 分隔线 -->
    <div class="toolbar-divider"></div>

    <!-- 中间填充：占位（让搜索框靠右） -->
    <div class="flex-1"></div>

    <!-- 右侧：全局搜索框 -->
    <div class="toolbar-section search-section flex items-center gap-2">
      <span class="search-icon">⌕</span>
      <input
        v-model="searchKeyword"
        class="search-input"
        :placeholder="searchPlaceholder"
        :disabled="!isConnected"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.global-toolbar {
  height: 48px;
  flex-shrink: 0;
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, var(--color-bg-dark) 100%);
  border-bottom: 1px solid var(--color-border-purple-2);
  position: relative;
  z-index: 10;

  // 顶部一条细高光，强化"工业面板"质感
  &::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 1px;
    background: linear-gradient(
      90deg,
      transparent 0%,
      rgba(255, 143, 163, 0.4) 30%,
      rgba(147, 112, 219, 0.4) 70%,
      transparent 100%
    );
  }
}

.toolbar-section {
  flex-shrink: 0;
}

.toolbar-divider {
  width: 1px;
  height: 22px;
  background: var(--color-border-purple-3);
  flex-shrink: 0;
}

// ─── 状态指示灯 ──────────────────────────────────────────────────────────────
.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
  box-shadow: 0 0 6px currentColor;
}

.status-dot-green {
  background: #4ade80;
  color: #4ade80;
}

.status-dot-yellow {
  background: #facc15;
  color: #facc15;
}

.status-dot-red {
  background: #ef4444;
  color: #ef4444;
}

.status-dot-gray {
  background: #6b7280;
  color: transparent;
  box-shadow: none;
}

.pulse {
  animation: pulse 1s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}

.status-text {
  font-size: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  letter-spacing: 0.5px;
  white-space: nowrap;
}

.text-connected { color: #4ade80; }
.text-connecting { color: #facc15; }
.text-error { color: #ef4444; }
.text-disconnected { color: var(--text-color-3); }

.error-detail {
  font-size: 11px;
  color: var(--text-color-3);
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

// ─── 工具栏按钮 ──────────────────────────────────────────────────────────────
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
    border-color: var(--color-border-pink-hover);
  }
}

.tb-btn-danger {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.4);
  color: #fca5a5;

  &:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.22);
    border-color: rgba(239, 68, 68, 0.6);
    color: #fecaca;
  }
}

.btn-icon-font {
  font-size: 11px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.spinning {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

// ─── 自动刷新开关 ────────────────────────────────────────────────────────────
.auto-refresh-label {
  font-size: 12px;
  color: var(--text-color-2);
  letter-spacing: 0.3px;
}

// ─── 搜索框 ──────────────────────────────────────────────────────────────────
.search-section {
  position: relative;
}

.search-icon {
  position: absolute;
  left: 8px;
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

  &:hover:not(:disabled) {
    border-color: var(--color-border-pink-hover);
  }

  &:focus:not(:disabled) {
    border-color: var(--color-primary);
    box-shadow: 0 0 0 2px var(--color-bg-pink-subtle);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}
</style>
