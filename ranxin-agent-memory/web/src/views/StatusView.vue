<template>
  <div class="sv">
    <GSectionHeading
      eyebrow="Volume III"
      title="服务状态"
      description="三处端点各自独立探测：API 走 /api/test，MCP 走 Streamable HTTP 握手，数据库走 /health 返回的记忆计数。"
    >
      <template #actions>
        <GButton variant="ghost" :icon="PulseOutline" @click="probeAll">重新探测</GButton>
      </template>
    </GSectionHeading>

    <div class="sv__grid">
      <GSurface v-for="service in services" :key="service.key" padding="lg" class="svc">
        <header class="svc__head">
          <span class="svc__icon">
            <RIcon :icon="service.icon" :size="16" />
          </span>
          <span class="svc__id">
            <span class="svc__name">{{ service.name }}</span>
            <span class="svc__role">{{ service.role }}</span>
          </span>
          <GBadge :tone="statusTone(service.state.status)" dot>{{ service.state.label }}</GBadge>
        </header>

        <dl class="svc__rows">
          <div v-for="row in service.rows" :key="row.label" class="svc__row">
            <dt>{{ row.label }}</dt>
            <dd :class="row.tone ? `is-${row.tone}` : ''">{{ row.value }}</dd>
          </div>
        </dl>

        <GButton
          variant="ghost"
          size="sm"
          block
          :loading="service.state.loading"
          @click="service.test"
        >
          {{ service.state.loading ? '探测中…' : '重新连接测试' }}
        </GButton>
      </GSurface>
    </div>

    <GSurface padding="none" class="console">
      <header class="console__head">
        <span class="console__title">
          <RIcon :icon="TerminalOutline" :size="15" />
          诊断输出
        </span>
        <GButton
          variant="primary"
          size="sm"
          :icon="PlayOutline"
          :loading="consoleRunning"
          @click="runConsoleTest"
        >
          {{ consoleRunning ? '执行中…' : '一键连通性测试' }}
        </GButton>
      </header>

      <div ref="consoleRef" class="console__body">
        <p v-if="consoleOutput.length === 0" class="console__empty">
          尚未运行诊断。点击右上角执行一次逐项排查。
        </p>
        <p
          v-for="(line, index) in consoleOutput"
          :key="index"
          class="console__line"
          :class="`is-${line.type}`"
        >
          <span class="console__time">[{{ line.time }}]</span>
          <span class="console__mark" aria-hidden="true">
            {{ line.type === 'success' ? '✓' : line.type === 'error' ? '✕' : '·' }}
          </span>
          <span class="console__text">{{ line.text }}</span>
        </p>
      </div>
    </GSurface>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, nextTick } from 'vue'
import GSectionHeading from '@/components/ui/GSectionHeading.vue'
import GSurface from '@/components/ui/GSurface.vue'
import GButton from '@/components/ui/GButton.vue'
import GBadge from '@/components/ui/GBadge.vue'
import RIcon from '@/components/RIcon.vue'
import {
  CloudOutline,
  GlobeOutline,
  PlayOutline,
  PulseOutline,
  ServerOutline,
  TerminalOutline,
} from '@vicons/ionicons5'
import { formatDate } from '@/utils/dayjs'
import type { BadgeTone } from '@/utils/meta'

interface ProbeState {
  status: string
  label: string
  loading: boolean
}

const apiStatus = ref<ProbeState & { delay: number }>({
  status: 'unknown',
  label: '未知',
  delay: 0,
  loading: false,
})

const mcpStatus = ref<ProbeState & { detail: string }>({
  status: 'unknown',
  label: '未知',
  detail: '通过 nginx 代理',
  loading: false,
})

const dbStatus = ref<ProbeState>({
  status: 'unknown',
  label: '未知',
  loading: false,
})

const consoleOutput = ref<Array<{ time: string; type: string; text: string }>>([])
const consoleRunning = ref(false)
const consoleRef = ref<HTMLElement | null>(null)

const statusTone = (status: string): BadgeTone => {
  switch (status) {
    case 'online':
      return 'ok'
    case 'slow':
      return 'warn'
    case 'offline':
    case 'error':
      return 'alert'
    case 'testing':
      return 'sky'
    default:
      return 'neutral'
  }
}

const services = computed(() => [
  {
    key: 'api',
    name: 'API 服务器',
    role: 'REST · /api',
    icon: GlobeOutline,
    state: apiStatus.value,
    test: testApi,
    rows: [
      { label: '接入地址', value: 'memory.ranxin.cc/api' },
      {
        label: '响应延迟',
        value: apiStatus.value.delay > 0 ? `${apiStatus.value.delay}ms` : '—',
        tone: apiStatus.value.delay > 1000 ? 'warn' : apiStatus.value.delay > 0 ? 'ok' : '',
      },
    ],
  },
  {
    key: 'mcp',
    name: 'MCP 服务端',
    role: 'Streamable HTTP',
    icon: CloudOutline,
    state: mcpStatus.value,
    test: testMcp,
    rows: [
      { label: '连接端点', value: 'memory.ranxin.cc/mcp' },
      { label: '连通状态', value: mcpStatus.value.detail, tone: 'sky' },
    ],
  },
  {
    key: 'db',
    name: 'PG 向量库',
    role: 'pgvector',
    icon: ServerOutline,
    state: dbStatus.value,
    test: testDb,
    rows: [
      { label: '引擎', value: 'PostgreSQL + pgvector' },
      { label: '向量维度', value: '512 dim' },
      { label: 'Embedding', value: 'bge-small-zh-v1.5' },
    ],
  },
])

const now = () => formatDate(Date.now(), 'HH:mm:ss')

const addLine = (text: string, type: 'info' | 'success' | 'error' = 'info') => {
  consoleOutput.value.push({ time: now(), type, text })
}

const scrollConsole = async () => {
  await nextTick()
  if (consoleRef.value) {
    consoleRef.value.scrollTop = consoleRef.value.scrollHeight
  }
}

const testApi = async () => {
  apiStatus.value.loading = true
  apiStatus.value.status = 'testing'
  apiStatus.value.label = '探测中'

  const start = Date.now()
  try {
    const response = await fetch('/api/test')
    if (response.ok) {
      const delay = Date.now() - start
      apiStatus.value.delay = delay
      apiStatus.value.status = delay < 1000 ? 'online' : 'slow'
      apiStatus.value.label = delay < 1000 ? '正常' : '较慢'
    } else {
      apiStatus.value.status = 'offline'
      apiStatus.value.label = '离线'
      apiStatus.value.delay = 0
    }
  } catch {
    apiStatus.value.status = 'offline'
    apiStatus.value.label = '离线'
    apiStatus.value.delay = 0
  } finally {
    apiStatus.value.loading = false
  }
}

const testMcp = async () => {
  mcpStatus.value.loading = true
  mcpStatus.value.status = 'testing'
  mcpStatus.value.label = '探测中'

  try {
    const versionResponse = await fetch('/mcp/version')
    if (!versionResponse.ok) throw new Error(`HTTP ${versionResponse.status}`)

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 5000)

    const initResponse = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'status-test', version: '1.0' },
        },
        id: 1,
      }),
      signal: controller.signal,
    })

    window.clearTimeout(timeoutId)

    if (initResponse.ok) {
      mcpStatus.value.status = 'online'
      mcpStatus.value.label = '正常'
      mcpStatus.value.detail = '端点响应正常'
    } else {
      mcpStatus.value.status = 'offline'
      mcpStatus.value.label = '异常'
      mcpStatus.value.detail = `HTTP ${initResponse.status}`
    }
  } catch (error: any) {
    mcpStatus.value.status = 'offline'
    mcpStatus.value.label = '异常'
    mcpStatus.value.detail = error?.name === 'AbortError' ? '连接超时' : '连接失败'
  } finally {
    mcpStatus.value.loading = false
  }
}

const testDb = async () => {
  dbStatus.value.loading = true
  dbStatus.value.status = 'testing'
  dbStatus.value.label = '探测中'

  try {
    const response = await fetch('/health')
    if (response.ok) {
      dbStatus.value.status = 'online'
      dbStatus.value.label = '正常'
    } else {
      dbStatus.value.status = 'error'
      dbStatus.value.label = '错误'
    }
  } catch {
    dbStatus.value.status = 'error'
    dbStatus.value.label = '错误'
  } finally {
    dbStatus.value.loading = false
  }
}

const probeAll = () => {
  testApi()
  testMcp()
  testDb()
}

const runConsoleTest = async () => {
  consoleOutput.value = []
  consoleRunning.value = true

  addLine('开始系统检测…', 'info')
  await scrollConsole()

  addLine('检查 API 服务器…', 'info')
  try {
    const start = Date.now()
    const response = await fetch('/api/test')
    if (response.ok) {
      const data = await response.json()
      const delay = Date.now() - start
      addLine(`API 正常（${delay}ms）· ${data.server} v${data.version}`, 'success')
      apiStatus.value.status = 'online'
      apiStatus.value.label = '正常'
      apiStatus.value.delay = delay
    } else {
      addLine(`API 失败：HTTP ${response.status}`, 'error')
      apiStatus.value.status = 'offline'
      apiStatus.value.label = '离线'
    }
  } catch (error: any) {
    addLine(`API 连接失败：${error.message}`, 'error')
    apiStatus.value.status = 'offline'
    apiStatus.value.label = '离线'
  }
  await scrollConsole()

  addLine('检查 MCP 服务（POST /mcp）…', 'info')
  try {
    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 5000)

    const response = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'status-test', version: '1.0' },
        },
        id: 1,
      }),
      signal: controller.signal,
    })

    window.clearTimeout(timeoutId)
    if (response.ok) {
      addLine('MCP 正常 · POST /mcp 握手成功', 'success')
      mcpStatus.value.status = 'online'
      mcpStatus.value.label = '正常'
      mcpStatus.value.detail = '端点响应正常'
    } else {
      addLine(`MCP 异常：HTTP ${response.status}`, 'error')
      mcpStatus.value.status = 'offline'
      mcpStatus.value.label = '异常'
    }
  } catch (error: any) {
    addLine(`MCP 连接失败：${error?.name === 'AbortError' ? '连接超时' : error.message}`, 'error')
    mcpStatus.value.status = 'offline'
    mcpStatus.value.label = '异常'
  }
  await scrollConsole()

  addLine('检查数据库…', 'info')
  try {
    const response = await fetch('/health')
    if (response.ok) {
      const data = await response.json()
      addLine(`数据库正常 · 记忆总数 ${data.memories_count}`, 'success')
      dbStatus.value.status = 'online'
      dbStatus.value.label = '正常'
    } else {
      addLine(`数据库错误：HTTP ${response.status}`, 'error')
      dbStatus.value.status = 'error'
      dbStatus.value.label = '错误'
    }
  } catch (error: any) {
    addLine(`数据库连接失败：${error.message}`, 'error')
    dbStatus.value.status = 'error'
    dbStatus.value.label = '错误'
  }

  addLine('检测完成', 'success')
  consoleRunning.value = false
  await scrollConsole()
}

onMounted(probeAll)
</script>

<style scoped>
.sv {
  display: flex;
  flex-direction: column;
}

.sv__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-top: 24px;
}

/* ── 服务卡 ── */
.svc {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.svc__head {
  display: flex;
  align-items: center;
  gap: 11px;
  padding-bottom: 13px;
  border-bottom: 1px solid var(--line-1);
}

.svc__icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  color: var(--sakura);
}

.svc__id {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.svc__name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--fg-1);
}

.svc__role {
  font-family: var(--font-mono);
  font-size: 9.5px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.svc__rows {
  display: flex;
  flex-direction: column;
  gap: 9px;
  margin: 0;
  flex: 1;
}

.svc__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.svc__row dt {
  font-size: 11.5px;
  color: var(--fg-4);
  flex-shrink: 0;
}

.svc__row dd {
  margin: 0;
  font-family: var(--font-mono);
  font-size: 11.5px;
  color: var(--fg-2);
  text-align: right;
  word-break: break-all;
}

.svc__row dd.is-ok {
  color: var(--ok);
}

.svc__row dd.is-warn {
  color: var(--warn);
}

.svc__row dd.is-sky {
  color: var(--sky);
}

/* ── 诊断终端 ── */
.console {
  margin-top: 16px;
  overflow: hidden;
}

.console__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line-1);
  background: rgba(237, 234, 244, 0.015);
}

.console__title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: var(--font-mono);
  font-size: 10.5px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--fg-3);
}

.console__body {
  max-height: 340px;
  min-height: 132px;
  overflow-y: auto;
  padding: 12px 16px 16px;
  background: #070b15;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.7;
}

.console__empty {
  margin: 0;
  padding: 34px 0;
  text-align: center;
  font-size: 11.5px;
  color: var(--fg-4);
}

.console__line {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin: 0;
  padding: 4px 0;
  border-bottom: 1px solid rgba(237, 234, 244, 0.03);
}

.console__line:last-child {
  border-bottom: 0;
}

.console__time {
  flex-shrink: 0;
  color: var(--fg-4);
}

.console__mark {
  flex-shrink: 0;
  width: 10px;
  text-align: center;
  color: var(--fg-4);
}

.console__line.is-success .console__mark,
.console__line.is-success .console__text {
  color: var(--ok);
}

.console__line.is-error .console__mark,
.console__line.is-error .console__text {
  color: #e8848b;
}

.console__line.is-info .console__text {
  color: var(--fg-2);
}

.console__text {
  flex: 1;
  word-break: break-word;
  user-select: text;
}

@media (max-width: 1100px) {
  .sv__grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .sv__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .console__head {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
}
</style>
