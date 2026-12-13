<script setup lang="ts">
// 底部状态栏：FPS、RTT、最近 3 条操作日志、当前选中对象 ID
import { useCirnoData } from '../composables/useCirnoData'
import { useEngineContext } from '../composables/useEngineContext'

const { fps, rtt, logs, selectedObjectId, connectionStatus } = useCirnoData()
const { engineLabel, provider } = useEngineContext()

// RTT 颜色：<100ms 绿 / 100-500ms 黄 / >500ms 红
const rttColorClass = computed(() => {
  if (rtt.value === 0) return 'rtt-idle'
  if (rtt.value < 100) return 'rtt-good'
  if (rtt.value < 500) return 'rtt-warn'
  return 'rtt-bad'
})

// 仅展示最近 3 条日志
const recentLogs = computed(() => logs.value.slice(0, 3))

// 日志级别对应颜色
function logLevelClass(level: string): string {
  switch (level) {
    case 'ERROR': return 'log-error'
    case 'WARN': return 'log-warn'
    default: return 'log-info'
  }
}

// 日志结果对应字符
function logResultIcon(result: string): string {
  if (result === 'success') return '✓'
  if (result === 'fail') return '✕'
  return '·'
}

function logResultClass(result: string): string {
  if (result === 'success') return 'result-success'
  if (result === 'fail') return 'result-fail'
  return 'result-other'
}
</script>

<template>
  <div class="status-bar flex items-center px-3 gap-3">
    <!-- 左侧：FPS + RTT -->
    <div class="sb-section sb-left flex items-center gap-3">
      <div class="metric metric-fps">
        <span class="metric-label">FPS</span>
        <span class="metric-value">{{ fps || '--' }}</span>
      </div>
      <div class="sb-divider"></div>
      <div class="metric metric-rtt">
        <span class="metric-label">RTT</span>
        <span :class="['metric-value', rttColorClass]">
          {{ connectionStatus === 'connected' ? `${rtt}ms` : '--' }}
        </span>
      </div>
      <div class="sb-divider"></div>
      <div
        class="metric metric-engine"
        :title="provider ? `提供者：${provider.name} v${provider.version}` : '未识别引擎'"
      >
        <span class="metric-label">ENGINE</span>
        <span class="engine-name" :class="{ unknown: !engineLabel }">
          {{ engineLabel || '未识别' }}
        </span>
        <span v-if="provider" class="engine-provider">
          {{ provider.channel === 'live' ? '运行时' : provider.id }}
        </span>
      </div>
    </div>

    <div class="sb-divider"></div>

    <!-- 中间：最近 3 条操作日志（横向滚动） -->
    <div class="sb-section sb-logs flex-1 min-w-0 overflow-hidden">
      <div class="logs-list flex items-center gap-3 overflow-x-auto whitespace-nowrap">
        <span v-if="!recentLogs.length" class="logs-empty">暂无操作日志</span>
        <span
          v-for="(log, idx) in recentLogs"
          :key="idx"
          class="log-item"
        >
          <span class="log-time">{{ log.time }}</span>
          <span :class="['log-level', logLevelClass(log.level)]">{{ log.level }}</span>
          <span class="log-action">{{ log.action }}</span>
          <span v-if="log.target" class="log-target">→ {{ log.target }}</span>
          <span :class="['log-result', logResultClass(log.result)]">{{ logResultIcon(log.result) }}</span>
        </span>
      </div>
    </div>

    <div class="sb-divider"></div>

    <!-- 右侧：当前选中对象 ID -->
    <div class="sb-section sb-right flex items-center gap-2">
      <span class="metric-label">SEL</span>
      <span class="selected-id">
        {{ selectedObjectId || '—' }}
      </span>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.status-bar {
  height: 28px;
  flex-shrink: 0;
  background: var(--color-bg-deep);
  border-top: 1px solid var(--color-border-purple-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--text-color-2);
  position: relative;
  z-index: 10;
}

.sb-section {
  flex-shrink: 0;
}

.sb-divider {
  width: 1px;
  height: 14px;
  background: var(--color-border-purple-3);
  flex-shrink: 0;
}

// ─── 指标显示 ────────────────────────────────────────────────────────────────
.metric {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.metric-label {
  color: var(--text-color-3);
  letter-spacing: 0.5px;
  font-size: 10px;
}

.metric-value {
  font-weight: 600;
  letter-spacing: 0.3px;
}

.metric-fps .metric-value {
  color: #4ade80; // FPS 始终绿色
}

// ─── 引擎提供者 ──────────────────────────────────────────────────────────────
.engine-name {
  color: var(--color-text-primary);
  letter-spacing: 0.2px;

  &.unknown {
    color: var(--text-color-3);
    font-style: italic;
  }
}

.engine-provider {
  font-size: 9px;
  padding: 0 4px;
  border-radius: 3px;
  background: rgba(147, 112, 219, 0.18);
  color: var(--color-secondary-light);
}

.rtt-good { color: #4ade80; }
.rtt-warn { color: #facc15; }
.rtt-bad { color: #ef4444; }
.rtt-idle { color: var(--text-color-3); }

// ─── 日志列表 ────────────────────────────────────────────────────────────────
.logs-list {
  &::-webkit-scrollbar {
    height: 0;
    display: none;
  }
}

.logs-empty {
  color: var(--text-color-3);
  font-style: italic;
  letter-spacing: 0.5px;
}

.log-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 8px;
  border-right: 1px solid var(--color-border-purple-2);

  &:last-child {
    border-right: none;
  }
}

.log-time {
  color: var(--text-color-3);
  font-size: 10px;
}

.log-level {
  font-weight: 700;
  font-size: 10px;
  letter-spacing: 0.5px;
  padding: 0 3px;
  border-radius: 2px;
}

.log-info {
  color: #8be9fd;
  background: rgba(139, 233, 253, 0.1);
}

.log-warn {
  color: #facc15;
  background: rgba(250, 204, 21, 0.12);
}

.log-error {
  color: #ef4444;
  background: rgba(239, 68, 68, 0.12);
}

.log-action {
  color: var(--color-text-primary);
}

.log-target {
  color: var(--text-color-2);
}

.log-result {
  font-weight: 700;
  margin-left: 2px;
}

.result-success { color: #4ade80; }
.result-fail { color: #ef4444; }
.result-other { color: var(--text-color-3); }

// ─── 选中对象 ID ──────────────────────────────────────────────────────────────
.selected-id {
  color: var(--color-primary-light);
  font-weight: 600;
  letter-spacing: 0.3px;
  min-width: 60px;
  text-align: right;
}
</style>
