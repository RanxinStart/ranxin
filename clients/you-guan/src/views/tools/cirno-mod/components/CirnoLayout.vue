<script setup lang="ts">
// 游戏编辑器主布局容器
// 结构：顶部全局工具栏 + Tabs 栏 + 主内容区（keep-alive）+ 底部状态栏
import { useRoute, useRouter } from 'vue-router'
import { darkTheme, type GlobalThemeOverrides } from 'naive-ui'
import type { Component } from 'vue'
import GlobalToolbar from './GlobalToolbar.vue'
import StatusBar from './StatusBar.vue'
import DashboardTab from './tabs/DashboardTab.vue'
import ActorsTab from './tabs/ActorsTab.vue'
import ItemsTab from './tabs/ItemsTab.vue'
import MapsTab from './tabs/MapsTab.vue'
import VariablesTab from './tabs/VariablesTab.vue'
import SwitchesTab from './tabs/SwitchesTab.vue'
import ConsoleTab from './tabs/ConsoleTab.vue'
import LogsTab from './tabs/LogsTab.vue'
import TranslateTab from './tabs/TranslateTab.vue'
import EventsTab from './tabs/EventsTab.vue'
import ShortcutsTab from './tabs/ShortcutsTab.vue'
import { useEngineContext } from '../composables/useEngineContext'
import { useCirnoData } from '../composables/useCirnoData'

// Tab 定义：key / 显示名 / Unicode 图标 / 对应组件 / 需要的能力（任一满足即可）
//
// `features` 为空 = 永远可用（引擎信息、日志这类不依赖游戏内数据的页）。
// 能力 id 由宿主的能力目录定义，见 docs/standards/engine-plugin-api.md。
interface TabDef {
  key: string
  name: string
  icon: string
  component: Component
  features?: string[]
}

const tabs: TabDef[] = [
  { key: 'dashboard', name: '仪表盘', icon: '◆', component: DashboardTab, features: ['editor.dashboard'] },
  { key: 'actors', name: '角色', icon: '▲', component: ActorsTab, features: ['editor.actors'] },
  { key: 'items', name: '物品', icon: '■', component: ItemsTab, features: ['editor.items'] },
  { key: 'maps', name: '地图', icon: '◉', component: MapsTab, features: ['editor.maps'] },
  { key: 'variables', name: '变量', icon: '#', component: VariablesTab, features: ['editor.variables'] },
  { key: 'switches', name: '开关', icon: '○', component: SwitchesTab, features: ['editor.switches'] },
  { key: 'console', name: '控制台', icon: '▷', component: ConsoleTab, features: ['editor.console'] },
  { key: 'events', name: '事件', icon: '⚡', component: EventsTab, features: ['editor.events'] },
  { key: 'shortcuts', name: '快捷键', icon: '⌘', component: ShortcutsTab, features: ['editor.shortcuts'] },
  { key: 'translate', name: '翻译', icon: '⌨', component: TranslateTab, features: ['translate.live', 'translate.file'] },
  { key: 'logs', name: '日志', icon: '☰', component: LogsTab },
]

// ─── 能力门禁 ────────────────────────────────────────────────────────────────
// 同一套界面服务不同引擎：引擎做不到的入口直接置灰，并在 title 里说明原因。
const engine = useEngineContext()
const { connectionStatus, connectForGame, probeChannel, resetConnection } =
  useCirnoData()

function tabDisabled(tab: TabDef): boolean {
  if (!tab.features?.length) return false
  // 解析完成前不禁用，避免打开页面时先灰一下再亮
  if (!engine.resolvedOnce.value) return false
  return !engine.hasAny(tab.features)
}

function tabTitle(tab: TabDef): string {
  if (!tabDisabled(tab)) return ''
  return engine.reasonFor(tab.features![0])
}

onMounted(() => {
  engine.refresh()
})

// ─── 非 live 引擎（VX Ace）的自动连接 ─────────────────────────────────────────
// 直接连是不行的：游戏没启动时每次都要等满 5 秒超时才失败，失败又立刻被
// watcher 重新触发，界面就永远停在「连接中」。所以先做 600ms 的存活探测，
// 桥真活着才连；没连上就每 2 秒探一次，游戏起来后自动接上。
let probeTimer: number | null = null
let probeBusy = false
/** keep-alive 下页面可能只是被缓存，缓存期间不该继续轮询 */
let pageActive = true

function stopProbe() {
  if (probeTimer !== null) {
    window.clearInterval(probeTimer)
    probeTimer = null
  }
}

async function probeAndConnect(dir: string) {
  if (probeBusy) return
  if (connectionStatus.value === 'connected' || connectionStatus.value === 'connecting') return
  probeBusy = true
  try {
    // 通道类型由宿主按安装记录选（live 直连 / process 文件桥），这里不判断
    if ((await probeChannel(dir)).alive) await connectForGame(dir, true)
  } finally {
    probeBusy = false
  }
}

/**
 * 重新开始自动连接。
 *
 * 进页面时会先把残留的「连接中」清掉 —— 上一次的请求可能早就没人接结果了，
 * 那个状态没有任何意义。
 */
function startAutoConnect() {
  stopProbe()
  if (!pageActive) return

  // 先把残留状态归一：上一次的请求可能早就没人接结果了，那个「连接中」
  // 没有任何意义，而旧判断会因为它不是 disconnected 而永远不再重试。
  if (connectionStatus.value !== 'connected') resetConnection()

  const provider = engine.provider.value
  const dir = engine.gameDir.value
  if (!engine.resolvedOnce.value || !provider || !dir) return

  void probeAndConnect(dir)
  probeTimer = window.setInterval(() => void probeAndConnect(dir), 2000)
}

// 目录/提供者变化（换游戏、解析完成）时重来一次。按 id 而不是对象本身比较：
// 每次 engine.refresh() 都会给出新对象，对象比较会导致重复重启轮询。
watch(
  [
    () => engine.resolvedOnce.value,
    () => engine.provider.value?.id,
    () => engine.gameDir.value,
  ],
  startAutoConnect,
  { immediate: true },
)

onActivated(() => {
  pageActive = true
  startAutoConnect()
})

onDeactivated(() => {
  pageActive = false
  stopProbe()
})

onUnmounted(stopProbe)

// 连上/断开都重新解析：连上 = 内置通道；断开后回落到目录探测
watch(connectionStatus, (val, old) => {
  if (val === 'connected' || old === 'connected') engine.refresh()
})

// 当前页被禁用（换了引擎）时自动落到一个可用的页
watch(
  [() => engine.resolvedOnce.value, () => engine.provider.value],
  () => {
    const cur = tabs.find((t) => t.key === activeTab.value)
    if (!cur || !tabDisabled(cur)) return
    const fallback = tabs.find((t) => t.key === 'translate' && !tabDisabled(t))
    if (fallback) handleTabChange(fallback.key)
  },
)

const validTabKeys = tabs.map((t) => t.key)

// ─── URL 同步 ?tab=xxx ────────────────────────────────────────────────────────
const route = useRoute()
const router = useRouter()

const queryTab = route.query.tab
const initialTab =
  typeof queryTab === 'string' && validTabKeys.includes(queryTab) ? queryTab : 'dashboard'

const activeTab = ref<string>(initialTab)

function handleTabChange(val: string) {
  if (val === activeTab.value) return
  activeTab.value = val
  router.replace({ query: { ...route.query, tab: val } })
}

// 监听 URL 变化（例如浏览器后退）
watch(
  () => route.query.tab,
  (val) => {
    if (typeof val === 'string' && validTabKeys.includes(val) && val !== activeTab.value) {
      activeTab.value = val
    }
  },
)

const currentTabComponent = computed<Component>(() => {
  return tabs.find((t) => t.key === activeTab.value)?.component ?? DashboardTab
})

// ─── Naive UI 暗紫色主题覆盖 ──────────────────────────────────────────────────
const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#ff8fa3',
    primaryColorHover: '#ffb7c5',
    primaryColorPressed: '#ff6b9d',
    bodyColor: 'transparent',
    cardColor: 'rgba(52, 52, 104, 0.6)',
    modalColor: '#2a2a58',
    popoverColor: '#2a2a58',
    borderColor: 'rgba(147, 112, 219, 0.3)',
    borderRadius: '6px',
    textColor1: '#e8e8f0',
    textColor2: '#b8b8c8',
    textColor3: '#888898',
    fontSize: '13px',
  },
  Tabs: {
    color: 'transparent',
    cardColor: 'rgba(147, 112, 219, 0.15)',
    cardColorActive: 'rgba(255, 143, 163, 0.18)',
    tabTextColor: '#b8b8c8',
    tabTextColorActive: '#ffb7c5',
    tabTextColorHover: '#d4a5ff',
    barColor: '#ff8fa3',
    borderColor: 'rgba(147, 112, 219, 0.3)',
    tabFontWeight: '500',
  },
  Switch: {
    railColor: 'rgba(147, 112, 219, 0.3)',
    railColorActive: '#ff8fa3',
    buttonColor: '#e8e8f0',
  },
}
</script>

<template>
  <n-config-provider :theme="darkTheme" :theme-overrides="themeOverrides">
    <div class="cirno-layout flex flex-col">
      <!-- 顶部全局工具栏 -->
      <GlobalToolbar />

      <!-- Tabs 栏（仅作为切换器，pane 内容由下方 keep-alive 接管） -->
      <div class="tabs-bar-wrapper">
        <n-tabs
          v-model:value="activeTab"
          type="card"
          size="medium"
          :closable="false"
          :pane-style="{ display: 'none' }"
          @update:value="handleTabChange"
        >
          <n-tab-pane
            v-for="tab in tabs"
            :key="tab.key"
            :name="tab.key"
            :disabled="tabDisabled(tab)"
          >
            <template #tab>
              <span
                class="tab-label"
                :class="{ 'tab-label-disabled': tabDisabled(tab) }"
                :title="tabTitle(tab)"
              >
                <span class="tab-icon">{{ tab.icon }}</span>
                <span class="tab-name">{{ tab.name }}</span>
              </span>
            </template>
          </n-tab-pane>
        </n-tabs>
      </div>

      <!-- 主内容区（keep-alive 保留每个 Tab 的状态） -->
      <main class="cirno-content flex-1 min-h-0 overflow-hidden relative">
        <keep-alive>
          <component :is="currentTabComponent" :key="activeTab" />
        </keep-alive>
      </main>

      <!-- 底部状态栏 -->
      <StatusBar />
    </div>
  </n-config-provider>
</template>

<style lang="scss" scoped>
// 整体高度：100vh - 标题栏(36px) - main 的 pt-5(20px) = 100vh - 56px
// 这样修改器页面正好嵌入 IndexLayout 的 router-view 可视区域，无外层滚动
.cirno-layout {
  height: calc(100vh - 56px);
  width: 100%;
  background: var(--bg-color);
  position: relative;
  overflow: hidden;
}

// ─── Tabs 栏 ────────────────────────────────────────────────────────────────
.tabs-bar-wrapper {
  flex-shrink: 0;
  background: var(--color-bg-deep);
  border-bottom: 1px solid var(--color-border-purple-2);
  position: relative;
  z-index: 5;
  padding: 0 8px;

  // 隐藏 n-tabs 的 pane 容器（我们用 keep-alive 自己渲染内容）
  :deep(.n-tabs-pane-wrapper) {
    display: none !important;
  }

  :deep(.n-tabs) {
    height: 38px;
  }

  :deep(.n-tabs-nav) {
    height: 38px;
    border-bottom: none !important;
  }

  :deep(.n-tabs-wrapper) {
    height: 38px;
  }

  :deep(.n-tabs-tab) {
    height: 30px;
    margin-top: 4px;
    padding: 0 12px !important;
    border-radius: 4px 4px 0 0;
    border: 1px solid transparent !important;
    border-bottom: none !important;
    background: transparent !important;
    transition: all 0.18s ease;
    align-items: center;
    gap: 6px;
  }

  :deep(.n-tabs-tab:hover) {
    background: var(--color-bg-pink-subtle) !important;
    border-color: var(--color-border-purple-3) !important;
  }

  :deep(.n-tabs-tab--active) {
    background: var(--color-bg-pink-active) !important;
    border-color: var(--color-border-pink) !important;
    box-shadow: 0 -2px 8px rgba(255, 143, 163, 0.1);
  }

  // tab 之间间距
  :deep(.n-tabs-tab + .n-tabs-tab) {
    margin-left: 2px;
  }

  // 隐藏底部分隔线（卡片样式自带）
  :deep(.n-tabs-bar) {
    display: none;
  }

  // padding 调整
  :deep(.n-tabs-nav--card-type .n-tabs-tab) {
    padding: 0 14px;
  }
}

// ─── Tab 标签内容 ────────────────────────────────────────────────────────────
.tab-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  user-select: none;

  // 引擎不支持时整块变淡、光标提示不可点；title 里写明原因
  &.tab-label-disabled {
    opacity: 0.38;
    cursor: not-allowed;
  }
}

.tab-icon {
  font-size: 12px;
  line-height: 1;
  color: var(--color-secondary-light);
  transition: color 0.18s ease;
}

.tab-name {
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.4px;
  color: var(--text-color-2);
}

// 激活态由 n-tabs-tab--active 类控制，这里通过 :deep 联动图标/文字颜色
:deep(.n-tabs-tab--active) {
  .tab-icon {
    color: var(--color-primary-light);
    text-shadow: 0 0 6px var(--color-shadow-pink);
  }
  .tab-name {
    color: var(--color-primary-light);
  }
}

// ─── 主内容区 ────────────────────────────────────────────────────────────────
.cirno-content {
  background: var(--bg-color);
  position: relative;
  // 给内容区加一层细微的背景纹理（栅格点阵），强化工业编辑器质感
  &::before {
    content: '';
    position: absolute;
    inset: 0;
    background-image:
      radial-gradient(circle, rgba(147, 112, 219, 0.05) 1px, transparent 1px);
    background-size: 24px 24px;
    pointer-events: none;
    z-index: 0;
  }

  // 内容层级在纹理之上
  > * {
    position: relative;
    z-index: 1;
  }
}
</style>
