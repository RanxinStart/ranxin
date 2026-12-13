<script setup lang="ts">
// Logs Tab - 操作日志查看（级别过滤、清空、导出）
import { h } from 'vue'
import { NDataTable, NCheckboxGroup, NCheckbox, NTag, NPopconfirm, useMessage } from 'naive-ui'
import type { DataTableColumns } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { OperationLog, LogLevel } from '../../types'

const { logs, pushLog } = useCirnoData()
const message = useMessage()

// 级别过滤（默认全选）
const levelFilter = ref<LogLevel[]>(['INFO', 'WARN', 'ERROR'])
const levelOptions: { label: string; value: LogLevel }[] = [
  { label: 'INFO', value: 'INFO' },
  { label: 'WARN', value: 'WARN' },
  { label: 'ERROR', value: 'ERROR' },
]

const filteredLogs = computed(() => {
  return logs.value.filter((l) => levelFilter.value.includes(l.level))
})

// 级别对应的 Naive UI Tag 类型
function levelTagType(level: LogLevel): 'info' | 'warning' | 'error' {
  if (level === 'ERROR') return 'error'
  if (level === 'WARN') return 'warning'
  return 'info'
}

// 表格列定义
const columns: DataTableColumns<OperationLog> = [
  {
    title: '时间',
    key: 'time',
    width: 90,
    render(row) {
      return h('span', { class: 'cell-time' }, row.time)
    },
  },
  {
    title: '级别',
    key: 'level',
    width: 84,
    render(row) {
      return h(
        NTag,
        {
          type: levelTagType(row.level as LogLevel),
          size: 'small',
          bordered: false,
          class: 'level-tag',
        },
        { default: () => row.level },
      )
    },
  },
  {
    title: '操作',
    key: 'action',
    width: 140,
    render(row) {
      return h('span', { class: 'cell-action' }, row.action)
    },
  },
  {
    title: '目标',
    key: 'target',
    render(row) {
      return h(
        'span',
        { class: row.target ? 'cell-target' : 'cell-empty' },
        row.target || '—',
      )
    },
  },
  {
    title: '结果',
    key: 'result',
    width: 100,
    render(row) {
      const isSuccess = row.result === 'success'
      const isFail = row.result === 'fail'
      const cls = isSuccess ? 'result-success' : isFail ? 'result-fail' : 'result-other'
      const icon = isSuccess ? '✓' : isFail ? '✕' : '·'
      return h('span', { class: ['cell-result', cls] }, [
        h('span', { class: 'result-icon' }, icon),
        h('span', { class: 'result-text' }, row.result),
      ])
    },
  },
]

function clearLogs() {
  const count = logs.value.length
  logs.value = []
  pushLog('INFO', '清空日志', `已清空 ${count} 条`, 'success')
  message.success(`已清空 ${count} 条日志`)
}

function exportLogs() {
  if (!filteredLogs.value.length) {
    message.warning('没有可导出的日志')
    return
  }
  try {
    const lines = filteredLogs.value.map((l) => {
      return `[${l.time}] [${l.level}] ${l.action.padEnd(8)} | ${l.target.padEnd(40)} | ${l.result}`
    })
    const header = `# Cirno Modifier Logs - Exported at ${new Date().toISOString()}\n# Total: ${lines.length} entries\n\n`
    const text = header + lines.join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const ts = new Date().toISOString().replace(/[:.]/g, '-')
    const filename = `cirno-logs-${ts}.log`
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    pushLog('INFO', '导出日志', `已导出到 ${filename}`, 'success')
    message.success(`已导出到 ${filename}`)
  } catch (e) {
    message.error('导出失败: ' + String(e))
  }
}
</script>

<template>
  <div class="logs-tab h-full flex flex-col">
    <!-- 顶部工具栏 -->
    <div class="tab-header flex items-center justify-between px-5 py-2.5 border-b border-[var(--color-border-purple-2)]">
      <div class="header-left flex items-center gap-4">
        <div class="header-title flex items-center gap-2">
          <span class="title-icon">☰</span>
          <span class="title-text">操作日志</span>
          <span class="title-hint">共 {{ logs.length }} 条 / 显示 {{ filteredLogs.length }} 条</span>
        </div>
        <!-- 级别过滤 -->
        <div class="level-filter">
          <n-checkbox-group v-model:value="levelFilter" class="filter-group">
            <n-checkbox
              v-for="opt in levelOptions"
              :key="opt.value"
              :value="opt.value"
              :label="opt.label"
              :class="['level-checkbox', `chk-${opt.value.toLowerCase()}`]"
            />
          </n-checkbox-group>
        </div>
      </div>
      <div class="header-actions flex items-center gap-2">
        <button
          class="tb-btn"
          :disabled="!logs.length"
          @click="exportLogs"
        >
          <span class="btn-icon">⤓</span>
          <span>导出</span>
        </button>
        <n-popconfirm @positive-click="clearLogs">
          <template #trigger>
            <button
              class="tb-btn tb-btn-danger"
              :disabled="!logs.length"
            >
              <span class="btn-icon">✕</span>
              <span>清空</span>
            </button>
          </template>
          确认清空所有日志？此操作不可恢复
        </n-popconfirm>
      </div>
    </div>

    <!-- 日志表格 -->
    <div class="logs-table-wrap flex-1 min-h-0 p-3">
      <n-data-table
        :columns="columns"
        :data="filteredLogs"
        :bordered="false"
        :single-line="false"
        size="small"
        flex-height
        class="logs-table"
        :row-class-name="(row: OperationLog) => `log-row log-row-${(row.level as string).toLowerCase()}`"
      />
    </div>
  </div>
</template>

<style lang="scss" scoped>
.logs-tab {
  background: var(--bg-color);
  color: var(--text-color);
}

// ─── 顶部工具栏 ──────────────────────────────────────────────────────────────
.tab-header {
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, transparent 100%);
  flex-shrink: 0;
  flex-wrap: wrap;
  gap: 8px;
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

// ─── 级别过滤 ────────────────────────────────────────────────────────────────
.level-filter {
  display: flex;
  align-items: center;
  padding-left: 12px;
  border-left: 1px solid var(--color-border-purple-3);
}

.filter-group {
  display: flex;
  gap: 12px;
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

.btn-icon {
  font-size: 11px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

// ─── 表格容器 ────────────────────────────────────────────────────────────────
.logs-table-wrap {
  background: var(--bg-color);
}

.logs-table {
  // Naive UI DataTable 主题覆盖
  :deep(.n-data-table) {
    background: transparent;
  }

  :deep(.n-data-table-thead) {
    background: var(--color-bg-deep) !important;

    .n-data-table-th {
      background: var(--color-bg-deep) !important;
      color: var(--color-text-primary) !important;
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.3px;
      border-bottom: 1px solid var(--color-border-purple-3) !important;
      padding: 8px 12px !important;
    }
  }

  :deep(.n-data-table-tr) {
    background: transparent !important;

    &:hover {
      background: rgba(147, 112, 219, 0.08) !important;
    }

    .n-data-table-td {
      background: transparent !important;
      color: var(--text-color-1) !important;
      border-bottom: 1px solid var(--color-border-purple-2) !important;
      padding: 6px 12px !important;
      font-size: 12px;
    }
  }

  // 行级别视觉区分
  :deep(.log-row-error) {
    background: rgba(239, 68, 68, 0.06) !important;

    .n-data-table-td {
      background: rgba(239, 68, 68, 0.06) !important;
    }

    &:hover {
      background: rgba(239, 68, 68, 0.12) !important;

      .n-data-table-td {
        background: rgba(239, 68, 68, 0.12) !important;
      }
    }
  }

  :deep(.log-row-warn) {
    background: rgba(250, 204, 21, 0.05) !important;

    .n-data-table-td {
      background: rgba(250, 204, 21, 0.05) !important;
    }

    &:hover {
      background: rgba(250, 204, 21, 0.1) !important;

      .n-data-table-td {
        background: rgba(250, 204, 21, 0.1) !important;
      }
    }
  }

  // 行内容样式
  :deep(.cell-time) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    color: var(--text-color-3);
    font-size: 11px;
  }

  :deep(.cell-action) {
    color: var(--color-text-primary);
    font-weight: 500;
  }

  :deep(.cell-target) {
    color: var(--text-color-1);
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 11px;
  }

  :deep(.cell-empty) {
    color: var(--text-color-3);
    font-style: italic;
  }

  :deep(.cell-result) {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
  }

  :deep(.result-icon) {
    font-weight: 700;
    font-size: 12px;
  }

  :deep(.result-success) {
    .result-icon { color: #4ade80; }
    .result-text { color: #86efac; }
  }

  :deep(.result-fail) {
    .result-icon { color: #ef4444; }
    .result-text { color: #fca5a5; }
  }

  :deep(.result-other) {
    .result-icon { color: var(--text-color-3); }
    .result-text { color: var(--text-color-2); }
  }

  :deep(.level-tag) {
    font-weight: 600;
    font-size: 10px;
    letter-spacing: 0.5px;
  }

  // 滚动条
  :deep(.n-data-table-base-table) {
    &::-webkit-scrollbar {
      width: 8px;
      height: 8px;
    }
    &::-webkit-scrollbar-track {
      background: rgba(34, 34, 74, 0.35);
    }
    &::-webkit-scrollbar-thumb {
      background: var(--color-border-purple-4);
      border-radius: 4px;
      &:hover {
        background: var(--color-border-pink-hover);
      }
    }
  }
}

// ─── 级别复选框样式 ─────────────────────────────────────────────────────────
:deep(.level-checkbox) {
  .n-checkbox__label {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.5px;
    padding-left: 6px;
  }
}

:deep(.chk-info) .n-checkbox__label { color: #8be9fd; }
:deep(.chk-warn) .n-checkbox__label { color: #facc15; }
:deep(.chk-error) .n-checkbox__label { color: #ef4444; }
</style>
