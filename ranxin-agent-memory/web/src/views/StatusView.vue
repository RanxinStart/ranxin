<template>
  <div class="space-y-6 w-full">
    <!-- 页面标题 -->
    <div class="flex items-center justify-between mb-2">
      <h2 class="text-xl text-[var(--color-text-primary)] font-medium tracking-wide flex items-center gap-2 m-0">
        <RIcon :icon="PulseOutline" :size="20" class="text-[var(--color-primary)] animate-pulse" /> 系统服务状态
      </h2>
    </div>

    <!-- 状态卡片网格 -->
    <div class="grid gap-6 grid-cols-1 lg:grid-cols-3">
      <!-- API 服务器 -->
      <div :class="tailwindStyle.card">
        <div class="flex items-center gap-3 mb-4 pb-3 border-b border-[rgba(255,255,255,0.05)]">
          <RIcon :icon="GlobeOutline" :size="18" class="text-[var(--color-primary)]" />
          <span class="text-[15px] text-[var(--color-text-primary)] font-semibold flex-1">API 服务器</span>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" :class="badgeClasses[apiStatus.status]">
            {{ apiStatus.label }}
          </span>
        </div>
        <div class="flex flex-col gap-2.5 flex-1 justify-between">
          <div class="flex flex-col gap-2">
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">接入地址</span>
              <span :class="tailwindStyle.infoValue">memory.ranxin.cc/api</span>
            </div>
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">响应延迟</span>
              <span :class="[tailwindStyle.infoValue, apiStatus.delay > 1000 ? 'text-amber-400 font-bold animate-pulse' : 'text-emerald-400']">
                {{ apiStatus.delay > 0 ? `${apiStatus.delay}ms` : '-' }}
              </span>
            </div>
          </div>
          <button @click="testApi" :class="[tailwindStyle.btnOutline, 'mt-4 w-full py-2 text-[13px] flex items-center justify-center gap-1.5']" :disabled="apiStatus.loading">
            <RIcon :icon="PulseOutline" :size="13" class="animate-pulse" /> {{ apiStatus.loading ? '测试中...' : '重新连接测试' }}
          </button>
        </div>
      </div>

      <!-- MCP 服务 -->
      <div :class="tailwindStyle.card" class="border-[rgba(147,112,219,0.3)]">
        <div class="flex items-center gap-3 mb-4 pb-3 border-b border-[rgba(255,255,255,0.05)]">
          <RIcon :icon="CloudOutline" :size="18" class="text-[var(--color-secondary)]" />
          <span class="text-[15px] text-[var(--color-text-primary)] font-semibold flex-1">MCP 服务端</span>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" :class="badgeClasses[mcpStatus.status]">
            {{ mcpStatus.label }}
          </span>
        </div>
        <div class="flex flex-col gap-2.5 flex-1 justify-between">
          <div class="flex flex-col gap-2">
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">连接端点</span>
              <span :class="tailwindStyle.infoValue">memory.ranxin.cc/mcp</span>
            </div>
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">传输通道</span>
              <span :class="tailwindStyle.infoValue">Streamable HTTP SSE</span>
            </div>
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">连通状态</span>
              <span :class="tailwindStyle.infoValue" class="text-[var(--color-secondary-light)]">{{ mcpStatus.detail }}</span>
            </div>
          </div>
          <button @click="testMcp" :class="[tailwindStyle.btnOutline, 'mt-4 w-full py-2 text-[13px] flex items-center justify-center gap-1.5']" :disabled="mcpStatus.loading">
            <RIcon :icon="PulseOutline" :size="13" class="animate-pulse" /> {{ mcpStatus.loading ? '测试中...' : '重新连接测试' }}
          </button>
        </div>
      </div>

      <!-- 数据库 -->
      <div :class="tailwindStyle.card" class="border-[rgba(80,200,120,0.3)]">
        <div class="flex items-center gap-3 mb-4 pb-3 border-b border-[rgba(255,255,255,0.05)]">
          <RIcon :icon="ServerOutline" :size="18" class="text-emerald-400" />
          <span class="text-[15px] text-[var(--color-text-primary)] font-semibold flex-1">PG 向量数据库</span>
          <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold" :class="badgeClasses[dbStatus.status]">
            {{ dbStatus.label }}
          </span>
        </div>
        <div class="flex flex-col gap-2.5 flex-1 justify-between">
          <div class="flex flex-col gap-2">
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">引擎技术</span>
              <span :class="tailwindStyle.infoValue">PostgreSQL + pgvector</span>
            </div>
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">向量维度</span>
              <span :class="tailwindStyle.infoValue">512 Dim</span>
            </div>
            <div :class="tailwindStyle.infoRow">
              <span :class="tailwindStyle.infoLabel">Embedding</span>
              <span :class="tailwindStyle.infoValue">bge-small-zh-v1.5</span>
            </div>
          </div>
          <button @click="testDb" :class="[tailwindStyle.btnOutline, 'mt-4 w-full py-2 text-[13px] flex items-center justify-center gap-1.5']" :disabled="dbStatus.loading">
            <RIcon :icon="PulseOutline" :size="13" class="animate-pulse" /> {{ dbStatus.loading ? '测试中...' : '重新连接测试' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 终端接口测试 -->
    <div class="bg-[rgba(10,10,20,0.65)] border border-[rgba(147,112,219,0.25)] rounded-2xl p-5 min-[1920px]:p-6 shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
      <div class="flex justify-between items-center mb-4">
        <div class="flex items-center gap-2">
          <RIcon :icon="TerminalOutline" :size="18" class="text-[var(--color-secondary)]" />
          <h3 class="text-[15px] font-semibold text-[var(--color-text-primary)] m-0">诊断测试输出终端</h3>
        </div>
        <button @click="runConsoleTest" :class="tailwindStyle.btnPrimary" :disabled="consoleRunning" class="flex items-center gap-1.5">
          <RIcon :icon="PlayOutline" :size="14" class="text-white" />
          <span>{{ consoleRunning ? '测试执行中...' : '一键连通性测试' }}</span>
        </button>
      </div>

      <!-- 终端输出 -->
      <div v-if="consoleOutput.length > 0" class="bg-[rgba(0,0,0,0.55)] border border-[rgba(255,255,255,0.05)] rounded-xl p-4 max-h-[360px] overflow-y-auto shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)] font-mono text-[13px] scrollbar-thin">
        <div
          v-for="(line, idx) in consoleOutput"
          :key="idx"
          class="flex gap-3 py-2 border-b border-[rgba(255,255,255,0.02)] last:border-0 font-mono tracking-wide leading-relaxed"
        >
          <span class="text-[rgba(147,112,219,0.7)] shrink-0 select-none">[{{ line.time }}]</span>
          <span class="flex items-center gap-1.5 flex-1 select-all" :class="{
            'text-emerald-400': line.type === 'success',
            'text-rose-400': line.type === 'error',
            'text-[var(--color-text-primary)]': line.type === 'info'
          }">
            <RIcon v-if="line.type === 'success'" :icon="CheckmarkOutline" :size="13" class="text-emerald-400 shrink-0" />
            <RIcon v-else-if="line.type === 'error'" :icon="CloseOutline" :size="13" class="text-rose-400 shrink-0" />
            <span class="inline-block w-1.5 h-1.5 rounded-full bg-[var(--color-primary)] shrink-0 animate-ping" v-else></span>
            {{ line.text }}
          </span>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-else class="text-center p-12 text-[var(--color-text-muted)] text-sm border border-dashed border-[var(--color-border-pink)] rounded-xl bg-[rgba(0,0,0,0.2)]">
        <div class="flex flex-col items-center gap-3">
          <RIcon :icon="TerminalOutline" :size="32" class="text-[var(--color-text-muted)] opacity-50" />
          <p class="m-0 text-xs">点击右上角"一键连通性测试"可逐项排查 API、MCP、数据库健康度状态。</p>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { formatDate } from '@/utils/dayjs'
import RIcon from '@/components/RIcon.vue'
import { PulseOutline, GlobeOutline, CloudOutline, ServerOutline, PlayOutline, CheckmarkOutline, CloseOutline, TerminalOutline } from '@vicons/ionicons5'

const tailwindStyle = {
  card: 'p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col justify-between hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_rgba(255,143,163,0.12)] transition-all duration-300',
  btnPrimary: 'bg-gradient-to-br from-[var(--color-primary)] to-[var(--color-primary-deep)] text-white rounded-xl px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:shadow-[0_4px_15px_var(--color-shadow-pink)] disabled:opacity-50 disabled:cursor-not-allowed',
  btnOutline: 'bg-transparent border border-[var(--color-border-pink)] rounded-xl text-[var(--color-primary)] px-4 py-2 text-sm font-medium cursor-pointer transition-all duration-300 hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_var(--color-shadow-pink)] disabled:opacity-40 disabled:cursor-not-allowed',
  infoRow: 'flex justify-between items-center py-1.5 border-b border-[rgba(255,255,255,0.02)] last:border-0',
  infoLabel: 'text-[13px] text-[var(--color-text-muted)] font-medium',
  infoValue: 'text-[13px] text-[var(--color-text-primary)] font-mono',
}

const badgeClasses: Record<string, string> = {
  online: 'bg-[rgba(80,200,120,0.15)] text-[#50c878] border border-[rgba(80,200,120,0.3)]',
  offline: 'bg-[rgba(255,80,80,0.15)] text-[#ff6b6b] border border-[rgba(255,80,80,0.3)]',
  error: 'bg-[rgba(255,80,80,0.15)] text-[#ff6b6b] border border-[rgba(255,80,80,0.3)]',
  slow: 'bg-[rgba(255,193,7,0.15)] text-[#ffc107] border border-[rgba(255,193,7,0.3)]',
  testing: 'bg-[rgba(147,112,219,0.15)] text-[var(--color-secondary)] border border-[rgba(147,112,219,0.3)]',
  unknown: 'bg-[rgba(136,136,160,0.15)] text-[var(--color-text-muted)] border border-[rgba(136,136,160,0.3)]',
}

const apiStatus = ref({
  status: 'unknown',
  label: '未知',
  delay: 0,
  loading: false,
})

const mcpStatus = ref({
  status: 'unknown',
  label: '未知',
  detail: '通过 nginx 代理',
  loading: false,
})

const dbStatus = ref({
  status: 'unknown',
  label: '未知',
  loading: false,
})

const consoleOutput = ref<Array<{time: string, type: string, text: string}>>([])
const consoleRunning = ref(false)

const now = () => {
  return formatDate(Date.now(), 'HH:mm:ss')
}

const addLine = (text: string, type: 'info' | 'success' | 'error' = 'info') => {
  consoleOutput.value.push({ time: now(), type, text })
}

const testApi = async () => {
  apiStatus.value.loading = true
  apiStatus.value.status = 'testing'
  apiStatus.value.label = '测试中'

  const start = Date.now()
  try {
    const res = await fetch('/api/test')
    if (res.ok) {
      const delay = Date.now() - start
      apiStatus.value.delay = delay
      apiStatus.value.status = delay < 1000 ? 'online' : 'slow'
      apiStatus.value.label = delay < 1000 ? '正常' : '较慢'
    } else {
      apiStatus.value.status = 'offline'
      apiStatus.value.label = '离线'
      apiStatus.value.delay = 0
    }
  } catch (e) {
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
  mcpStatus.value.label = '测试中'

  try {
    // 测试 /mcp/version REST 端点
    const versionRes = await fetch('/mcp/version')
    if (!versionRes.ok) throw new Error(`HTTP ${versionRes.status}`)

    // 测试 POST /mcp Streamable HTTP 端点
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 5000)

    const initRes = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'status-test', version: '1.0' }
        },
        id: 1
      }),
      signal: controller.signal,
    })

    clearTimeout(timeoutId)

    if (initRes.ok) {
      mcpStatus.value.status = 'online'
      mcpStatus.value.label = '正常'
      mcpStatus.value.detail = 'MCP 端点响应正常'
    } else {
      mcpStatus.value.status = 'offline'
      mcpStatus.value.label = '异常'
      mcpStatus.value.detail = `HTTP ${initRes.status}`
    }
  } catch (e: any) {
    mcpStatus.value.status = 'offline'
    mcpStatus.value.label = '异常'
    mcpStatus.value.detail = e.name === 'AbortError' ? '连接超时' : '连接失败'
  } finally {
    mcpStatus.value.loading = false
  }
}

const testDb = async () => {
  dbStatus.value.loading = true
  dbStatus.value.status = 'testing'
  dbStatus.value.label = '测试中'

  try {
    const res = await fetch('/health')
    if (res.ok) {
      dbStatus.value.status = 'online'
      dbStatus.value.label = '正常'
    } else {
      dbStatus.value.status = 'error'
      dbStatus.value.label = '错误'
    }
  } catch (e) {
    dbStatus.value.status = 'error'
    dbStatus.value.label = '错误'
  } finally {
    dbStatus.value.loading = false
  }
}

const runConsoleTest = async () => {
  consoleOutput.value = []
  consoleRunning.value = true

  addLine('开始系统检测...', 'info')

  addLine('检查 API 服务器...', 'info')
  try {
    const start = Date.now()
    const res = await fetch('/api/test')
    if (res.ok) {
      const data = await res.json()
      const delay = Date.now() - start
      addLine(`API 服务器正常 (${delay}ms) - ${data.server} v${data.version}`, 'success')
      apiStatus.value.status = 'online'
      apiStatus.value.label = '正常'
      apiStatus.value.delay = delay
    } else {
      addLine(`API 服务器失败: HTTP ${res.status}`, 'error')
      apiStatus.value.status = 'offline'
      apiStatus.value.label = '离线'
    }
  } catch (e: any) {
    addLine(`API 服务器连接失败: ${e.message}`, 'error')
    apiStatus.value.status = 'offline'
    apiStatus.value.label = '离线'
  }

  addLine('检查 MCP 服务 (POST /mcp)...', 'info')
  try {
    const ctrl = new AbortController()
    const tid = setTimeout(() => ctrl.abort(), 5000)

    const res = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'status-test', version: '1.0' }
        },
        id: 1
      }),
      signal: ctrl.signal,
    })

    clearTimeout(tid)
    if (res.ok) {
      addLine('MCP 服务正常 - POST /mcp 响应正常', 'success')
      mcpStatus.value.status = 'online'
      mcpStatus.value.label = '正常'
      mcpStatus.value.detail = 'MCP 端点响应正常'
    } else {
      addLine(`MCP 响应异常: HTTP ${res.status}`, 'error')
      mcpStatus.value.status = 'offline'
      mcpStatus.value.label = '异常'
    }
  } catch (e: any) {
    addLine(`MCP 连接失败: ${e.name === 'AbortError' ? '连接超时' : e.message}`, 'error')
    mcpStatus.value.status = 'offline'
    mcpStatus.value.label = '异常'
  }

  addLine('检查数据库...', 'info')
  try {
    const res = await fetch('/health')
    if (res.ok) {
      const data = await res.json()
      addLine(`数据库正常 - 记忆总数: ${data.memories_count}`, 'success')
      dbStatus.value.status = 'online'
      dbStatus.value.label = '正常'
    } else {
      addLine(`数据库错误: HTTP ${res.status}`, 'error')
      dbStatus.value.status = 'error'
      dbStatus.value.label = '错误'
    }
  } catch (e: any) {
    addLine(`数据库连接失败: ${e.message}`, 'error')
    dbStatus.value.status = 'error'
    dbStatus.value.label = '错误'
  }

  addLine('所有检测完成', 'success')
  consoleRunning.value = false
}

onMounted(() => {
  testApi()
  testMcp()
  testDb()
})
</script>

<style scoped>
/* 滚动条美化 */
.scrollbar-thin::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.scrollbar-thin::-webkit-scrollbar-track {
  background: rgba(0, 0, 0, 0.2);
  border-radius: 3px;
}
.scrollbar-thin::-webkit-scrollbar-thumb {
  background: rgba(147, 112, 219, 0.3);
  border-radius: 3px;
}
.scrollbar-thin::-webkit-scrollbar-thumb:hover {
  background: rgba(147, 112, 219, 0.5);
}
</style>
