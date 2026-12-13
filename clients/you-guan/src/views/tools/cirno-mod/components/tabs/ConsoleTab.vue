<script setup lang="ts">
// Console Tab - JS 控制台，执行任意 RPG Maker 表达式并展示结果
import { invoke } from '@tauri-apps/api/core'
import { NSelect, NPopconfirm } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'

const { pushLog, connectionStatus } = useCirnoData()
const isConnected = computed(() => connectionStatus.value === 'connected')

// ─── 预设代码片段 ────────────────────────────────────────────────────────────
interface Snippet {
  label: string
  code: string
}

const PRESET_SNIPPETS: Snippet[] = [
  { label: '全队满血', code: '$gameParty.members().forEach(a => { a._hp = a.mhp; a._mp = a.mmp; })' },
  { label: '获得 10000 金币', code: '$gameParty.gainGold(10000)' },
  { label: '获得全部物品', code: '$dataItems.forEach((item, i) => { if (item) $gameParty.gainItem(item, 99); })' },
  { label: '显示变量列表', code: 'JSON.stringify($gameVariables._data.slice(0, 100))' },
  { label: '显示开关列表', code: 'JSON.stringify($gameSwitches._data.slice(0, 100))' },
  { label: '玩家穿墙开', code: '$gamePlayer.setThrough(true)' },
  { label: '玩家穿墙关', code: '$gamePlayer.setThrough(false)' },
  { label: '当前队伍角色', code: 'JSON.stringify($gameParty.members().map(a => a.name()))' },
]

const snippetOptions = PRESET_SNIPPETS.map((s, i) => ({ label: s.label, value: i }))

// ─── 输出记录 ────────────────────────────────────────────────────────────────
type EntryKind = 'input' | 'output' | 'error'
interface LogEntry {
  kind: EntryKind
  text: string
  ts: string
}

const output = ref<LogEntry[]>([])
const input = ref<string>('')
const running = ref(false)
const outputEl = ref<HTMLDivElement | null>(null)
const textareaEl = ref<HTMLTextAreaElement | null>(null)
const selectedSnippet = ref<number | null>(null)

// ─── 命令历史浏览 ────────────────────────────────────────────────────────────
const history = ref<string[]>([])
const historyIdx = ref<number>(-1) // -1 表示正在编辑新行

function currentTime(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// 美化结果：JSON.stringify / 基本类型 / 字符串
function formatResult(v: unknown): string {
  if (v === undefined) return 'undefined'
  if (v === null) return 'null'
  if (typeof v === 'string') return v
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  try {
    return JSON.stringify(v, null, 2)
  } catch {
    return String(v)
  }
}

async function scrollToBottom() {
  await nextTick()
  if (outputEl.value) {
    outputEl.value.scrollTop = outputEl.value.scrollHeight
  }
}

// ─── 执行 ────────────────────────────────────────────────────────────────────
async function execute() {
  const code = input.value.trim()
  if (!code || running.value) return
  running.value = true
  // 推入历史
  history.value.push(code)
  historyIdx.value = -1
  // 输出区追加输入
  output.value.push({ kind: 'input', text: code, ts: currentTime() })

  try {
    const result = await invoke<unknown>('cirno_eval', { expression: code })
    const pretty = formatResult(result)
    output.value.push({ kind: 'output', text: pretty, ts: currentTime() })
    pushLog('INFO', 'JS 执行', code.slice(0, 60), 'success')
  } catch (e) {
    output.value.push({ kind: 'error', text: String(e), ts: currentTime() })
    pushLog('ERROR', 'JS 执行', code.slice(0, 60), 'fail')
  } finally {
    running.value = false
    input.value = ''
    await scrollToBottom()
    // 焦点回到 textarea
    await nextTick()
    textareaEl.value?.focus()
  }
}

function clearOutput() {
  output.value = []
}

// 选择代码片段 → 填入输入框（不立即执行）
function handleSnippetSelect(val: string | number | null) {
  if (val == null) return
  const idx = Number(val)
  if (Number.isNaN(idx) || !PRESET_SNIPPETS[idx]) return
  input.value = PRESET_SNIPPETS[idx].code
  selectedSnippet.value = null
  textareaEl.value?.focus()
}

// ─── 键盘事件 ────────────────────────────────────────────────────────────────
function handleKeydown(e: KeyboardEvent) {
  // Ctrl/Cmd + Enter 提交
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    execute()
    return
  }
  // Tab 缩进（不切焦点）
  if (e.key === 'Tab') {
    e.preventDefault()
    const target = e.target as HTMLTextAreaElement
    const start = target.selectionStart
    const end = target.selectionEnd
    const indent = '  '
    if (start === end) {
      // 无选区：插入 2 空格
      const before = input.value.slice(0, start)
      const after = input.value.slice(end)
      input.value = before + indent + after
      nextTick(() => {
        target.selectionStart = target.selectionEnd = start + indent.length
      })
    } else {
      // 有选区：每行增加缩进
      const selected = input.value.slice(start, end)
      const indented = selected
        .split('\n')
        .map((line) => indent + line)
        .join('\n')
      input.value = input.value.slice(0, start) + indented + input.value.slice(end)
      nextTick(() => {
        target.selectionStart = start
        target.selectionEnd = start + indented.length
      })
    }
    return
  }
  // 上下方向键浏览历史（仅单行输入时，避免和多行编辑冲突）
  if (e.key === 'ArrowUp' && !e.shiftKey && !input.value.includes('\n')) {
    if (history.value.length === 0) return
    e.preventDefault()
    if (historyIdx.value === -1) {
      historyIdx.value = history.value.length - 1
    } else if (historyIdx.value > 0) {
      historyIdx.value--
    }
    input.value = history.value[historyIdx.value] ?? ''
    return
  }
  if (e.key === 'ArrowDown' && !e.shiftKey && !input.value.includes('\n')) {
    if (historyIdx.value === -1) return
    e.preventDefault()
    if (historyIdx.value < history.value.length - 1) {
      historyIdx.value++
      input.value = history.value[historyIdx.value] ?? ''
    } else {
      historyIdx.value = -1
      input.value = ''
    }
  }
}

onMounted(() => {
  textareaEl.value?.focus()
})

onActivated(() => {
  nextTick(() => {
    textareaEl.value?.focus()
  })
})
</script>

<template>
  <div class="console-tab h-full flex flex-col">
    <!-- 未连接提示横幅 -->
    <div v-if="!isConnected" class="disconnected-banner">
      未连接到游戏，请先在工具栏连接
    </div>

    <!-- 顶部工具栏 -->
    <div class="console-header flex items-center justify-between px-5 py-2.5 border-b border-[var(--color-border-purple-2)]">
      <div class="header-title flex items-center gap-2">
        <span class="title-icon">▷</span>
        <span class="title-text">JS 控制台</span>
        <span class="title-hint">Ctrl+Enter 执行 · Tab 缩进 · ↑↓ 浏览历史</span>
      </div>
      <div class="header-actions flex items-center gap-2">
        <n-select
          v-model:value="selectedSnippet"
          size="small"
          placeholder="代码片段"
          :options="snippetOptions"
          class="snippet-select"
          @update:value="handleSnippetSelect"
        />
        <n-popconfirm @positive-click="clearOutput">
          <template #trigger>
            <button class="tb-btn">
              <span class="btn-icon">✕</span>
              <span>清空</span>
            </button>
          </template>
          确认清空所有输出？此操作不可恢复
        </n-popconfirm>
      </div>
    </div>

    <!-- 输出区域（约 60% 高度） -->
    <div ref="outputEl" class="console-output">
      <div v-if="!output.length" class="output-empty">
        <span class="empty-icon">▸</span>
        <span class="empty-text">在下方输入 RPG Maker JS 表达式并按 Ctrl+Enter 执行</span>
      </div>
      <div
        v-for="(entry, idx) in output"
        :key="idx"
        :class="['log-line', `log-${entry.kind}`]"
      >
        <span class="log-time">{{ entry.ts }}</span>
        <span class="log-prefix">{{ entry.kind === 'input' ? '>' : entry.kind === 'output' ? '≤' : '!' }}</span>
        <pre class="log-text">{{ entry.text }}</pre>
      </div>
    </div>

    <!-- 输入区域（约 40% 高度） -->
    <div class="console-input border-t border-[var(--color-border-purple-2)]">
      <div class="input-toolbar flex items-center justify-between px-4 py-1.5 border-b border-[var(--color-border-purple-2)]">
        <span class="input-hint">输入 JS 代码</span>
        <button
          class="tb-btn tb-btn-primary"
          :disabled="running || !input.trim() || !isConnected"
          @click="execute"
        >
          <span class="btn-icon">▶</span>
          <span>{{ running ? '执行中...' : '执行' }}</span>
        </button>
      </div>
      <textarea
        ref="textareaEl"
        v-model="input"
        class="code-input"
        spellcheck="false"
        placeholder="// $gameParty.gainGold(10000)"
        @keydown="handleKeydown"
      ></textarea>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.console-tab {
  background: var(--bg-color);
  color: var(--text-color);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

.disconnected-banner {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: #fca5a5;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  margin: 8px 16px 0;
  font-family: ui-sans-serif, system-ui, sans-serif;
}

// ─── 顶部工具栏 ──────────────────────────────────────────────────────────────
.console-header {
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, transparent 100%);
  flex-shrink: 0;
  font-family: inherit;
}

.header-title {
  font-size: 13px;
  font-family: ui-sans-serif, system-ui, sans-serif;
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

.snippet-select {
  width: 180px;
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
  font-family: ui-sans-serif, system-ui, sans-serif;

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

.btn-icon {
  font-size: 11px;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

// ─── 输出区域 ────────────────────────────────────────────────────────────────
.console-output {
  flex: 3 1 0;
  min-height: 0;
  overflow-y: auto;
  background: var(--color-bg-deepest);
  padding: 8px 0;

  &::-webkit-scrollbar {
    width: 8px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 4px;
    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}

.output-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  height: 100%;
  color: var(--text-color-3);
  font-size: 12px;
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.empty-icon {
  font-size: 28px;
  color: var(--color-border-purple-4);
}

// ─── 日志行 ──────────────────────────────────────────────────────────────────
.log-line {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 4px 16px;
  border-left: 2px solid transparent;
  font-size: 12px;
  line-height: 1.6;

  &:hover {
    background: rgba(147, 112, 219, 0.06);
  }
}

.log-time {
  color: var(--text-color-3);
  font-size: 11px;
  flex-shrink: 0;
  margin-top: 1px;
}

.log-prefix {
  flex-shrink: 0;
  font-weight: 700;
  margin-top: 1px;
  width: 12px;
  text-align: center;
}

.log-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-family: inherit;
  font-size: 12px;
  flex: 1;
  min-width: 0;
}

.log-input {
  border-left-color: var(--color-secondary);

  .log-prefix {
    color: var(--color-secondary-light);
  }
  .log-text {
    color: #d4a5ff;
  }
}

.log-output {
  border-left-color: #4ade80;

  .log-prefix {
    color: #4ade80;
  }
  .log-text {
    color: #86efac;
  }
}

.log-error {
  border-left-color: #ef4444;
  background: rgba(239, 68, 68, 0.04);

  .log-prefix {
    color: #ef4444;
  }
  .log-text {
    color: #fca5a5;
  }
}

// ─── 输入区域 ────────────────────────────────────────────────────────────────
.console-input {
  flex: 2 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background: var(--color-bg-deep);
}

.input-toolbar {
  flex-shrink: 0;
  background: var(--color-bg-dark);
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.input-hint {
  font-size: 11px;
  color: var(--text-color-3);
  letter-spacing: 0.5px;
}

.code-input {
  flex: 1;
  width: 100%;
  border: none;
  outline: none;
  background: var(--color-bg-deepest);
  color: var(--color-text-primary);
  padding: 10px 16px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.6;
  resize: none;
  tab-size: 2;

  &::placeholder {
    color: var(--text-color-3);
    font-style: italic;
  }

  &::-webkit-scrollbar {
    width: 8px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 4px;
    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}
</style>
