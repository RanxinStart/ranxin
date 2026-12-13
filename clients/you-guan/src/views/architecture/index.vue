<script setup lang="ts">
// 应用架构 —— 把「一个目录如何变成一组可用功能」拆成五层，用于开发时定位问题。
//
//   扫描目录 → 引擎识别 → 提供者 → 能力路由 → 插件清单
//
// 内容与原来的「引擎」页一致（这里完整保留），只是换成开发视图：
// 每一层单独成卡，状态、依据、上下游一眼可见。业务入口仍然由能力门禁控制。
import { computed, onMounted, ref } from 'vue'
import { open } from '@tauri-apps/plugin-dialog'
import { useMessage } from 'naive-ui'
import {
  listEnginePlugins,
  type EngineFeature,
  type EnginePluginInfo,
  type RejectedPlugin,
} from '@/rust/enginePlugin'
import { useEngineContext } from '@/views/tools/cirno-mod/composables/useEngineContext'

const message = useMessage()
const engine = useEngineContext()

// ─── 插件清单（能力目录本身由 useEngineContext 拉取） ────────────────────────
const plugins = ref<EnginePluginInfo[]>([])
const rejected = ref<RejectedPlugin[]>([])
const loadingPlugins = ref(false)

async function refreshPlugins() {
  loadingPlugins.value = true
  try {
    const res = await listEnginePlugins()
    plugins.value = res.plugins || []
    rejected.value = res.rejected || []
  } catch (e) {
    message.error(`读取插件列表失败: ${e}`, { duration: 8000 })
  } finally {
    loadingPlugins.value = false
  }
}

onMounted(async () => {
  await refreshPlugins()
  if (!engine.resolvedOnce.value) await engine.refresh()
})

// ─── 五层状态 ────────────────────────────────────────────────────────────────
const dir = computed(() => engine.gameDir.value)
const resolution = computed(() => engine.resolution.value)
const provider = computed(() => engine.provider.value)
const reports = computed(() => resolution.value?.reports ?? [])
const features = computed(() => engine.features.value)

const stages = computed(() => [
  {
    key: 'dir',
    label: '扫描目录',
    hint: '游戏从哪里来',
    state: dir.value ? 'ok' : 'wait',
    detail: dir.value ? '已锁定目录' : '等待选择',
  },
  {
    key: 'probe',
    label: '引擎识别',
    hint: '谁认得这个目录',
    state: !engine.resolvedOnce.value
      ? 'wait'
      : resolution.value?.matched
        ? 'ok'
        : 'fail',
    detail: !engine.resolvedOnce.value
      ? '未扫描'
      : resolution.value?.matched
        ? `${resolution.value.displayName || resolution.value.engineId}`
        : '没有命中',
  },
  {
    key: 'provider',
    label: '提供者',
    hint: '能力由插件进程还是运行时通道执行',
    state: provider.value ? 'ok' : engine.resolvedOnce.value ? 'fail' : 'wait',
    detail: provider.value
      ? provider.value.channel === 'live'
        ? `${provider.value.id}（运行时注入）`
        : provider.value.id
      : '未确定',
  },
  {
    key: 'cap',
    label: '能力路由',
    hint: '哪些入口可用',
    state: provider.value ? 'ok' : 'wait',
    detail: provider.value
      ? `${(provider.value.provides || []).length} 项能力`
      : '未确定',
  },
  {
    key: 'plugin',
    label: '插件清单',
    hint: '宿主发现了谁',
    state: plugins.value.length ? 'ok' : 'wait',
    detail: `${plugins.value.length} 个`,
  },
] as const)

// 点击链路节点：滚动到对应卡片并短暂高亮
const activeStage = ref<string>('dir')
function focusStage(key: string) {
  activeStage.value = key
  document.getElementById(`arch-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

// ─── 能力按组展示（目录来自宿主，前端不硬编码） ──────────────────────────────
const featureGroups = computed(() => {
  const map = new Map<string, EngineFeature[]>()
  for (const f of features.value) {
    if (!map.has(f.group)) map.set(f.group, [])
    map.get(f.group)!.push(f)
  }
  return [...map.entries()].map(([name, items]) => ({ name, items }))
})

function hasFeature(id: string): boolean {
  return engine.has(id)
}

// ─── 目录选择 ────────────────────────────────────────────────────────────────
async function pickGameDir() {
  try {
    const picked = await open({ title: '选择游戏目录', directory: true, multiple: false })
    if (!picked || Array.isArray(picked)) return
    await engine.setGameDir(picked as string)
    message.success('已重新解析该目录')
  } catch (e) {
    message.error(`选择目录失败: ${e}`)
  }
}

async function rescan() {
  await engine.refresh()
  await refreshPlugins()
}
</script>

<template>
  <div class="arch-page">
    <!-- 页头 -->
    <header class="arch-header">
      <div>
        <div class="arch-eyebrow">DEVELOPMENT VISUALIZER</div>
        <h1 class="arch-title">应用架构</h1>
        <p class="arch-sub">
          一个游戏目录如何变成一组可用功能：扫描目录 → 引擎识别 → 提供者 → 能力路由 → 插件清单。
          某一层出问题，就只看那一层。
        </p>
      </div>
      <div class="arch-actions">
        <button class="arch-btn" :disabled="engine.loading.value" @click="rescan">
          <span>⟳</span> {{ engine.loading.value ? '解析中...' : '重新解析' }}
        </button>
      </div>
    </header>

    <!-- 链路总览 -->
    <div class="flow-strip">
      <template v-for="(s, i) in stages" :key="s.key">
        <button
          class="flow-node"
          :class="[`is-${s.state}`, { active: activeStage === s.key }]"
          @click="focusStage(s.key)"
        >
          <span class="flow-index">{{ String(i + 1).padStart(2, '0') }}</span>
          <span class="flow-main">
            <span class="flow-label">{{ s.label }}</span>
            <span class="flow-detail">{{ s.detail }}</span>
          </span>
          <span class="flow-state-dot"></span>
        </button>
        <span
          v-if="i < stages.length - 1"
          class="flow-arrow"
          :class="{ passed: stages[i + 1].state === 'ok' }"
        >→</span>
      </template>
    </div>

    <!-- 分层详情 -->
    <div class="stage-list">
      <!-- ① 扫描目录 -->
      <section id="arch-dir" class="arch-stage" :class="{ focused: activeStage === 'dir' }">
        <div class="stage-rail"><span class="rail-no">01</span></div>
        <div class="stage-content">
          <div class="stage-head">
            <h2>扫描目录</h2>
            <span class="stage-hint">所有判断的起点；来源优先级：实时连接 &gt; 手动选择 &gt; 最近启动</span>
          </div>
          <div class="path-row">
            <span class="path-label">游戏目录</span>
            <span class="path-value" :class="{ empty: !dir }">{{ dir || '未选择' }}</span>
            <button class="arch-btn small" @click="pickGameDir">选择游戏</button>
          </div>
          <div class="source-row">
            <span class="source-tag" :class="{ on: resolution?.matched }">
              {{ resolution?.matched ? '已解析' : engine.resolvedOnce.value ? '未命中' : '待解析' }}
            </span>
            <span v-if="resolution?.engineId" class="source-tag">{{ resolution.engineId }}</span>
            <span v-if="resolution?.confidence != null" class="source-tag">
              置信度 {{ Math.round((resolution.confidence ?? 0) * 100) }}%
            </span>
          </div>
        </div>
      </section>

      <!-- ② 引擎识别 -->
      <section id="arch-probe" class="arch-stage" :class="{ focused: activeStage === 'probe' }">
        <div class="stage-rail"><span class="rail-no">02</span></div>
        <div class="stage-content">
          <div class="stage-head">
            <h2>引擎识别</h2>
            <span class="stage-hint">每个插件独立探测，按置信度选提供者；不执行游戏代码</span>
          </div>
          <div v-if="!reports.length" class="empty-hint">
            还没有探测结果。先选一个游戏目录。
          </div>
          <div v-else class="probe-list">
            <div v-for="r in reports" :key="r.pluginId" class="probe-row" :class="{ hit: r.matched }">
              <span class="probe-badge">{{ r.matched ? 'MATCH' : 'MISS' }}</span>
              <span class="probe-plugin">{{ r.pluginId }}</span>
              <span v-if="r.matched" class="probe-detail">
                {{ r.displayName || r.engineId }}
                <span v-if="r.variant" class="probe-variant">{{ r.variant }}</span>
                <span v-if="r.confidence != null" class="probe-conf">
                  {{ Math.round((r.confidence ?? 0) * 100) }}%
                </span>
              </span>
              <span v-else class="probe-detail muted">{{ r.reason }}</span>
            </div>
            <div v-if="resolution?.evidence?.length" class="evidence-list">
              <span v-for="(e, i) in resolution.evidence" :key="i" class="evidence-item">{{ e }}</span>
            </div>
          </div>
          <div v-if="engine.error.value" class="error-hint">{{ engine.error.value }}</div>
        </div>
      </section>

      <!-- ③ 提供者 -->
      <section id="arch-provider" class="arch-stage" :class="{ focused: activeStage === 'provider' }">
        <div class="stage-rail"><span class="rail-no">03</span></div>
        <div class="stage-content">
          <div class="stage-head">
            <h2>提供者</h2>
            <span class="stage-hint">赢下识别的插件；运行时通道没有独立进程，读写走 /game 与 /translate</span>
          </div>
          <div v-if="!provider" class="empty-hint">还没有确定提供者。</div>
          <div v-else class="provider-card">
            <div class="provider-head">
              <span class="provider-name">{{ provider.name }}</span>
              <span class="provider-ver">v{{ provider.version }}</span>
              <span class="provider-tag" :class="{ live: provider.channel === 'live' }">
                {{ provider.channel === 'live' ? '运行时注入' : '插件进程' }}
              </span>
            </div>
            <div class="provider-desc">{{ provider.description }}</div>
            <div class="provider-meta">
              <span class="meta-chip">{{ provider.id }}</span>
              <span v-if="resolution?.variant" class="meta-chip">{{ resolution.variant }}</span>
              <span v-for="e in provider.engines" :key="e" class="meta-chip">{{ e }}</span>
            </div>
            <div class="provider-rpc">
              <span class="rpc-label">RPC 方法</span>
              <span class="rpc-value">{{ provider.capabilities.join(' · ') || '（无，走运行时通道）' }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ④ 能力路由 -->
      <section id="arch-cap" class="arch-stage" :class="{ focused: activeStage === 'cap' }">
        <div class="stage-rail"><span class="rail-no">04</span></div>
        <div class="stage-content">
          <div class="stage-head">
            <h2>能力路由</h2>
            <span class="stage-hint">UI 只认 provides；没有的能力，对应入口直接置灰</span>
          </div>
          <div v-if="!provider" class="empty-hint">等待提供者确定。</div>
          <template v-else>
            <div v-for="g in featureGroups" :key="g.name" class="cap-group">
              <div class="cap-group-name">{{ g.name }}</div>
              <div class="cap-grid">
                <div
                  v-for="f in g.items"
                  :key="f.id"
                  class="cap-item"
                  :class="{ on: hasFeature(f.id) }"
                  :title="f.id"
                >
                  <span class="cap-dot"></span>
                  <span class="cap-label">{{ f.label }}</span>
                  <span class="cap-state">{{ hasFeature(f.id) ? '可用' : '不可用' }}</span>
                </div>
              </div>
            </div>
          </template>
        </div>
      </section>

      <!-- ⑤ 插件清单 -->
      <section id="arch-plugin" class="arch-stage" :class="{ focused: activeStage === 'plugin' }">
        <div class="stage-rail"><span class="rail-no">05</span></div>
        <div class="stage-content">
          <div class="stage-head">
            <h2>插件清单</h2>
            <span class="stage-hint">宿主发现的插件与能力声明；被拒绝的会写明原因</span>
          </div>
          <div v-if="!plugins.length && !rejected.length" class="empty-hint">
            没有发现插件。插件放到 <code>plugins/&lt;id&gt;/</code> 并用 <code>plugin.json</code> 声明能力即可被发现。
          </div>
          <div class="plugin-list">
            <div
              v-for="p in plugins"
              :key="p.id"
              class="plugin-item"
              :class="{ active: p.id === provider?.id }"
            >
              <div class="plugin-row">
                <span class="plugin-name">{{ p.name }}</span>
                <span class="plugin-id">{{ p.id }} v{{ p.version }}</span>
                <span v-if="p.channel === 'live'" class="plugin-live">运行时注入</span>
                <span v-if="p.id === provider?.id" class="plugin-current">当前提供者</span>
              </div>
              <div class="plugin-provides">
                <span v-for="c in p.provides" :key="c" class="provide-chip">{{ c }}</span>
                <span v-if="!p.provides?.length" class="provide-chip muted">未声明 provides，按 RPC 推导</span>
              </div>
            </div>
          </div>
          <div v-if="rejected.length" class="rejected">
            <div class="rejected-title">{{ rejected.length }} 个插件被拒绝加载</div>
            <div v-for="r in rejected" :key="r.dir" class="rejected-row">
              <span class="rejected-dir">{{ r.dir }}</span>
              <span class="rejected-reason">{{ r.reason }}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.arch-page {
  min-height: 100%;
  padding: 22px 26px 40px;
  background: var(--bg-color);
  color: var(--color-text-primary);
}

.arch-header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  margin-bottom: 18px;
}

.arch-eyebrow {
  font-size: 10px;
  letter-spacing: 2px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-primary);
  opacity: 0.8;
}

.arch-title {
  margin: 3px 0 4px;
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 1px;
}

.arch-sub {
  margin: 0;
  font-size: 12px;
  line-height: 1.7;
  color: var(--text-color-3);
  max-width: 760px;
}

.arch-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.arch-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 12px;
  border-radius: 4px;
  border: 1px solid var(--color-border-pink-hover);
  background: rgba(255, 143, 163, 0.1);
  color: var(--color-primary-light);
  font-size: 12px;
  font-family: inherit;
  cursor: pointer;
  transition: background 0.18s ease, transform 0.18s ease;

  &:hover:not(:disabled) {
    background: rgba(255, 143, 163, 0.18);
    transform: translateY(-1px);
  }
  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  &.small {
    height: 24px;
    padding: 0 9px;
    font-size: 11px;
  }
}

// ─── 链路总览 ────────────────────────────────────────────────────────────────
.flow-strip {
  display: flex;
  align-items: stretch;
  gap: 0;
  margin-bottom: 18px;
  padding: 12px;
  border-radius: 6px;
  border: 1px solid var(--color-border-purple-2);
  background: var(--color-bg-deep);
  overflow-x: auto;
}

.flow-node {
  position: relative;
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1 0 150px;
  min-width: 150px;
  padding: 9px 11px;
  border-radius: 5px;
  border: 1px solid var(--color-border-purple-3);
  background: rgba(255, 255, 255, 0.02);
  color: var(--text-color-2);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    border-color: var(--color-border-pink-hover);
  }
  &.active {
    box-shadow: 0 0 0 1px var(--color-primary) inset;
  }
  &.is-ok {
    border-color: var(--color-border-pink);
    background: rgba(255, 143, 163, 0.08);
  }
  &.is-fail {
    border-color: rgba(248, 113, 113, 0.5);
    background: rgba(248, 113, 113, 0.06);
  }
}

.flow-index {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  color: var(--color-primary);
  opacity: 0.75;
}

.flow-main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 2px;
}

.flow-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
  white-space: nowrap;
}

.flow-detail {
  font-size: 10px;
  color: var(--text-color-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 130px;
}

.flow-state-dot {
  margin-left: auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-color-3);
  opacity: 0.4;
  flex-shrink: 0;

  .is-ok & {
    background: #4ade80;
    opacity: 1;
    box-shadow: 0 0 6px rgba(74, 222, 128, 0.6);
  }
  .is-fail & {
    background: #f87171;
    opacity: 1;
  }
}

.flow-arrow {
  display: flex;
  align-items: center;
  padding: 0 7px;
  color: var(--text-color-3);
  opacity: 0.45;
  font-size: 14px;
  flex-shrink: 0;

  &.passed {
    color: var(--color-primary);
    opacity: 0.9;
  }
}

// ─── 分层卡片 ────────────────────────────────────────────────────────────────
.stage-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-width: 1200px;
}

.arch-stage {
  display: flex;
  gap: 12px;
  padding: 14px 16px 14px 12px;
  border-radius: 6px;
  border: 1px solid var(--color-border-purple-2);
  background: rgba(255, 255, 255, 0.02);
  transition: border-color 0.2s ease, background 0.2s ease;

  &.focused {
    border-color: var(--color-border-pink);
    background: rgba(147, 112, 219, 0.06);
  }
}

.stage-rail {
  width: 30px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
}

.rail-no {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  color: var(--color-primary);
  border: 1px solid var(--color-border-pink);
  border-radius: 50%;
  width: 26px;
  height: 26px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.stage-content {
  flex: 1;
  min-width: 0;
}

.stage-head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 9px;

  h2 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
}

.stage-hint {
  font-size: 11px;
  color: var(--text-color-3);
}

.path-row {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.path-label {
  color: var(--text-color-3);
  flex-shrink: 0;
}

.path-value {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;

  &.empty {
    color: var(--text-color-3);
  }
}

.source-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.source-tag,
.meta-chip,
.probe-variant,
.probe-conf,
.evidence-item {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
  background: rgba(255, 255, 255, 0.05);
  border-radius: 3px;
  padding: 1px 6px;
}

.source-tag.on {
  color: var(--color-primary-light);
  background: rgba(255, 143, 163, 0.1);
}

.empty-hint {
  font-size: 11px;
  line-height: 1.7;
  color: var(--text-color-3);
  padding: 6px 0;

  code {
    color: var(--color-primary-light);
  }
}

.error-hint {
  margin-top: 7px;
  font-size: 11px;
  color: #fca5a5;
}

// ─── 探测明细 ────────────────────────────────────────────────────────────────
.probe-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.probe-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  padding: 4px 7px;
  border-radius: 3px;
  background: rgba(255, 255, 255, 0.02);

  &.hit {
    background: rgba(255, 143, 163, 0.07);
  }
}

.probe-badge {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 9px;
  min-width: 46px;
  text-align: center;
  padding: 1px 4px;
  border-radius: 3px;
  border: 1px solid var(--color-border-purple-3);
  color: var(--text-color-3);

  .hit & {
    color: var(--color-primary-light);
    border-color: var(--color-border-pink);
  }
}

.probe-plugin {
  font-family: ui-monospace, Consolas, monospace;
  min-width: 90px;
}

.probe-detail {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  color: var(--text-color-2);

  &.muted {
    color: var(--text-color-3);
  }
}

.evidence-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 5px;
}

// ─── 提供者 ──────────────────────────────────────────────────────────────────
.provider-card {
  padding: 10px 12px;
  border-radius: 4px;
  border: 1px solid var(--color-border-purple-2);
  background: rgba(147, 112, 219, 0.07);
}

.provider-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.provider-name {
  font-size: 13px;
  font-weight: 600;
}

.provider-ver {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
}

.provider-tag {
  font-size: 9px;
  padding: 1px 6px;
  border-radius: 8px;
  border: 1px solid var(--color-border-purple-3);
  color: var(--text-color-3);

  &.live {
    border-color: var(--color-border-pink);
    color: var(--color-primary-light);
  }
}

.provider-desc {
  margin-top: 5px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-color-2);
}

.provider-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 7px;
}

.provider-rpc {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 8px;
  font-size: 10px;
}

.rpc-label {
  color: var(--text-color-3);
  flex-shrink: 0;
}

.rpc-value {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-primary-light);
  word-break: break-all;
}

// ─── 能力矩阵 ────────────────────────────────────────────────────────────────
.cap-group {
  margin-top: 9px;

  &:first-child {
    margin-top: 0;
  }
}

.cap-group-name {
  font-size: 10px;
  color: var(--text-color-3);
  margin-bottom: 5px;
  letter-spacing: 1px;
}

.cap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 6px;
}

.cap-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 4px;
  border: 1px solid var(--color-border-purple-2);
  background: rgba(255, 255, 255, 0.02);
  font-size: 11px;
  color: var(--text-color-3);

  .cap-dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--text-color-3);
    opacity: 0.5;
    flex-shrink: 0;
  }
  .cap-state {
    margin-left: auto;
    font-size: 9px;
    opacity: 0.7;
  }

  &.on {
    border-color: var(--color-border-pink);
    background: rgba(255, 143, 163, 0.07);
    color: var(--color-primary-light);

    .cap-dot {
      background: var(--color-primary);
      opacity: 1;
      box-shadow: 0 0 6px var(--color-shadow-pink);
    }
    .cap-state {
      opacity: 1;
    }
  }
}

// ─── 插件清单 ────────────────────────────────────────────────────────────────
.plugin-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.plugin-item {
  padding: 8px 10px;
  border-radius: 4px;
  border: 1px solid var(--color-border-purple-2);
  background: rgba(255, 255, 255, 0.02);

  &.active {
    border-color: var(--color-border-pink);
    background: rgba(255, 143, 163, 0.06);
  }
}

.plugin-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.plugin-name {
  font-size: 12px;
  font-weight: 600;
}

.plugin-id {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
}

.plugin-live,
.plugin-current {
  font-size: 9px;
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--color-border-pink);
  color: var(--color-primary-light);
}

.plugin-current {
  border-color: var(--color-border-purple-3);
  color: var(--text-color-2);
}

.plugin-provides {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 6px;
}

.provide-chip {
  font-size: 9px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-2);
  background: rgba(255, 255, 255, 0.05);
  border-radius: 3px;
  padding: 1px 5px;

  &.muted {
    color: var(--text-color-3);
  }
}

.rejected {
  margin-top: 9px;
}

.rejected-title {
  font-size: 11px;
  color: #fca5a5;
  margin-bottom: 4px;
}

.rejected-row {
  display: flex;
  gap: 10px;
  font-size: 10px;
  color: var(--text-color-3);
  padding: 3px 6px;
  border-radius: 3px;
  background: rgba(248, 113, 113, 0.05);
}

.rejected-dir {
  font-family: ui-monospace, Consolas, monospace;
  min-width: 200px;
}

.rejected-reason {
  color: #fca5a5;
}

.muted {
  color: var(--text-color-3);
}
</style>
