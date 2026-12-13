<script setup lang="ts">
// 引擎插件的翻译流程（取词 → 导入译文 → 生成补丁 → 安装/还原）。
//
// 识别与能力矩阵已经搬到「应用架构」页（src/views/architecture/）；本组件只负责翻译。
// 组件仍保留三种 mode 以兼容旧调用：
//   mode="translate" → 只显示翻译流程（「翻译」页在非内置引擎时这样内嵌）
//   mode="all"       → 两者都显示（默认，独立调试用）
//   mode="probe"     → 只显示识别区（历史模式，当前 UI 不再使用）
//
// 这一层**不认识任何引擎**：怎么解包、怎么取词、怎么回写全在插件里，
// 这里只负责把参数传下去、把结果摆出来、把危险动作（写游戏目录）交给人确认。
// 契约见 docs/standards/engine-plugin-api.md。
import { onMounted, watch } from 'vue'
import { open } from '@tauri-apps/plugin-dialog'
import { readFile } from '@tauri-apps/plugin-fs'
import { useMessage } from 'naive-ui'
import { usePopupWindowsDialog } from '@/popup/Popup/WindowsDialog'
import {
  listEnginePlugins,
  collectEngineText,
  applyEnginePatch,
  installEnginePlan,
  restoreEnginePatch,
  getEngineInstallState,
  type EnginePluginInfo,
  type RejectedPlugin,
  type EngineProbeReport,
  type CollectSummary,
  type ApplySummary,
  type InstallReport,
  type RestoreReport,
  type InstallState,
} from '@/rust/enginePlugin'
import { openPath } from '@/rust/fs'
import CheckTag from '@/components/CheckTag/CheckTag.vue'
import { useEngineContext } from '../../composables/useEngineContext'
import {
  detectMtoolFileKind,
  parseMtoolTrs,
  parseMtoolTrsBin,
  resolveEntries,
  MtoolTrsUnsupportedError,
  type MtoolResolveStats,
} from '../../utils/mtoolTrs'

const props = withDefaults(
  defineProps<{
    /** probe = 只看引擎与能力；translate = 只做翻译；all = 全部 */
    mode?: 'all' | 'probe' | 'translate'
    /** 被别的页面嵌入时隐藏自己的标题栏、收紧边距 */
    embedded?: boolean
  }>(),
  { mode: 'all', embedded: false },
)

const showProbe = computed(() => props.mode !== 'translate')
const showTranslate = computed(() => props.mode !== 'probe')

const message = useMessage()
const engine = useEngineContext()

// 模板里直接用（顶层 ref 会自动解包）
const {
  features: engineFeatures,
  resolvedOnce,
  error: engineError,
  engineLabel,
  resolution,
  has: hasFeature,
} = engine

/**
 * 文件翻译区：只给没有运行时翻译通道的引擎显示。
 * 有 `translate.live` 的引擎在「翻译」页走实时注入，这里再摆一套只会让人选错。
 */
const translateEnabled = computed(
  () => showTranslate.value && !engine.has('translate.live') && engine.has('translate.file'),
)

/** 当前提供者的能力由谁执行（用于界面文案，不参与门禁） */
const isLiveChannel = computed(() => currentPlugin.value?.channel === 'live')

// ─── 偏好持久化（下次打开还停在同一个游戏/工作目录） ──────────────────────────
const LS_KEY = 'youguan.engineTab.v1'

function loadPref(): Record<string, string> {
  try {
    const raw = localStorage.getItem(LS_KEY)
    return raw ? (JSON.parse(raw) as Record<string, string>) : {}
  } catch {
    return {}
  }
}

const pref = loadPref()

function savePref() {
  try {
    localStorage.setItem(
      LS_KEY,
      JSON.stringify({
        gameDir: gameDir.value,
        workDir: workDir.value,
        pluginId: pluginId.value,
        mode: mode.value,
        fontName: fontName.value,
      }),
    )
  } catch {
    // 存不下就算了，不影响主流程
  }
}

function errText(e: unknown): string {
  if (typeof e === 'string') return e
  if (e instanceof Error) return e.message
  return String(e)
}

/** 拆路径：同时认 `\` 和 `/`（工作目录最终交给 Rust，混用分隔符也能走） */
function splitPath(p: string): [string, string] {
  const clean = p.replace(/[\\/]+$/, '')
  const i = Math.max(clean.lastIndexOf('\\'), clean.lastIndexOf('/'))
  return i < 0 ? ['', clean] : [clean.slice(0, i), clean.slice(i + 1)]
}

/** 工作目录默认放在**游戏目录旁边**：取词/产物都不该写进游戏目录 */
function defaultWorkDir(gameDir: string): string {
  const [parent, name] = splitPath(gameDir)
  return parent ? `${parent}/youguan-work/${name}` : `youguan-work/${name}`
}

// ─── 插件 ────────────────────────────────────────────────────────────────────
const plugins = ref<EnginePluginInfo[]>([])
const rejected = ref<RejectedPlugin[]>([])
const loadingPlugins = ref(false)

/**
 * 当前由谁负责：**只认能力解析结果**。
 * 用户不需要选插件 —— 同一引擎有多个实现时由置信度决定，选错了再去插件目录里排查。
 */
const pluginId = computed(() => engine.provider.value?.id || '')
const currentPlugin = computed(() => engine.provider.value)

async function refreshPlugins() {
  loadingPlugins.value = true
  try {
    const res = await listEnginePlugins()
    plugins.value = res.plugins || []
    rejected.value = res.rejected || []
  } catch (e) {
    message.error(`读取插件列表失败: ${errText(e)}`, { duration: 8000 })
  } finally {
    loadingPlugins.value = false
  }
}

const canCollect = computed(() => engine.has('translate.file'))
const canApply = computed(() => engine.has('translate.file'))

// ─── 游戏目录 / 探测 ─────────────────────────────────────────────────────────
// 目录与解析结果都存在引擎上下文里，和顶部页签的门禁共用同一份状态。
const gameDir = ref(engine.gameDir.value || pref.gameDir || '')
const probing = computed(() => engine.loading.value)
const reports = computed<EngineProbeReport[]>(() => engine.resolution.value?.reports ?? [])
const matchedReport = computed(() => reports.value.find((r) => r.matched) ?? null)

async function pickGameDir() {
  try {
    const dir = await open({ title: '选择游戏目录（含 Game.rgss3a 的那一层）', directory: true, multiple: false })
    if (!dir || Array.isArray(dir)) return
    gameDir.value = dir as string
    if (!workDir.value) workDir.value = defaultWorkDir(gameDir.value)
    savePref()
    await engine.setGameDir(gameDir.value)
    await refreshInstallState()
    announceResolution()
  } catch (e) {
    message.error(`选择目录失败: ${errText(e)}`)
  }
}

async function runProbe() {
  if (!gameDir.value) return
  await engine.refresh()
  announceResolution()
}

function announceResolution() {
  const r = engine.resolution.value
  if (r?.matched) {
    message.success(`识别为 ${r.displayName || r.engineId}（${r.variant || '默认'}）`, { duration: 4000 })
  } else {
    message.warning(r?.reason || '没有插件认出这个目录，可以看看下面的判定依据', { duration: 8000 })
  }
}

// 上下文里的目录变化（例如连上游戏）时同步到本页
watch(
  () => engine.gameDir.value,
  (dir) => {
    if (!dir || dir === gameDir.value) return
    gameDir.value = dir
    if (!workDir.value) workDir.value = defaultWorkDir(dir)
    savePref()
    refreshInstallState()
  },
)

// ─── 取词 ────────────────────────────────────────────────────────────────────
const COLLECT_MODES = ['all', 'events', 'database', 'scripts'] as const
type CollectMode = (typeof COLLECT_MODES)[number]
const savedMode = pref.mode as CollectMode | undefined
const mode = ref<CollectMode>(savedMode && COLLECT_MODES.includes(savedMode) ? savedMode : 'all')
const workDir = ref(pref.workDir || '')
const includeNames = ref(false)
const collecting = ref(false)
const collectSummary = ref<CollectSummary | null>(null)
/** 去重后的游戏侧原文，导入译文时用来算命中率（可能 6 万条以上，不做深层响应式） */
const collectedTexts = shallowRef<string[]>([])

async function pickWorkDir() {
  try {
    const dir = await open({ title: '选择工作目录（不能放在游戏目录内）', directory: true, multiple: false })
    if (!dir || Array.isArray(dir)) return
    workDir.value = dir as string
    savePref()
  } catch (e) {
    message.error(`选择目录失败: ${errText(e)}`)
  }
}

const topFields = computed(() => {
  const by = collectSummary.value?.byField || {}
  return Object.entries(by)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
})

async function runCollect() {
  if (!gameDir.value) {
    message.warning('请先选择游戏目录')
    return
  }
  if (!canCollect.value) {
    message.warning('当前插件不支持取词')
    return
  }
  collecting.value = true
  collectSummary.value = null
  try {
    const res = await collectEngineText(gameDir.value, pluginId.value, {
      mode: mode.value,
      outDir: workDir.value || undefined,
      includeSystemNames: includeNames.value,
      includeTexts: mode.value !== 'scripts',
    })
    collectSummary.value = res
    collectedTexts.value = res.texts ?? []
    // 换了取词结果，之前算出来的命中率就作废了
    matched.value = {}
    resolveStats.value = null
    importedInfo.value = null
    applyResult.value = null
    // 旧插件不认 includeTexts：不返回原文清单，后面的命中率就没法算。
    // 与其让用户在第 ③ 步对着"请先取词"发呆，不如在这里说清楚。
    if (mode.value !== 'scripts' && res.total > 0 && !collectedTexts.value.length) {
      message.warning(
        `插件 ${pluginId.value || '（未知）'} 没有返回原文清单（版本较旧）。请在 plugins/${pluginId.value || '<id>'} 下重新 cargo build 后再取词。`,
        { duration: 15000 },
      )
    }
    const n = res.scripts ? res.scripts.length : (res.unique ?? res.total)
    message.success(
      res.mode === 'scripts'
        ? `脚本段 ${n} 个${res.written != null ? `，导出 ${res.written} 个 .rb` : ''}`
        : `取词 ${res.total} 条（去重 ${res.unique ?? n}）`,
      { duration: 6000 },
    )
  } catch (e) {
    message.error(`取词失败: ${errText(e)}`, { duration: 12000 })
  } finally {
    collecting.value = false
  }
}

// ─── 导入译文 ────────────────────────────────────────────────────────────────
const garbledStrip = ref(false)
const importing = ref(false)
const importedInfo = ref<{ fileName: string; kind: string; total: number } | null>(null)
const resolveStats = ref<MtoolResolveStats | null>(null)
/** 命中后的 {原文: 译文}，直接喂给插件的 apply */
const matched = shallowRef<Record<string, string>>({})

const matchedCount = computed(() => Object.keys(matched.value).length)

async function pickTrsFile() {
  if (importing.value) return
  if (!collectedTexts.value.length) {
    message.warning('请先取词：命中率要拿游戏里的原文来比对')
    return
  }
  try {
    const path = await open({
      title: '选择翻译文件（MTool ManualTransFile / trsNdata / YouGuan JSON）',
      filters: [{ name: '翻译文件', extensions: ['json', 'bin'] }],
      multiple: false,
    })
    if (!path || Array.isArray(path)) return
    importing.value = true

    const filePath = path as string
    const bytes = await readFile(filePath)
    const kind = detectMtoolFileKind(bytes, filePath)
    const fileName = filePath.split(/[\\/]/).pop() || filePath
    const file =
      kind === 'trsDataBin' || kind === 'trsDataJson'
        ? parseMtoolTrsBin(bytes)
        : parseMtoolTrs(new TextDecoder('utf-8', { fatal: false }).decode(bytes))

    const { result, stats } = resolveEntries(collectedTexts.value, file.entries, {
      garbledPolicy: garbledStrip.value ? 'strip' : 'skip',
    })
    matched.value = result
    resolveStats.value = stats
    importedInfo.value = { fileName, kind, total: stats.mtoolTotal }
    message.success(
      `已加载 ${fileName}：${stats.mtoolTotal} 条 → 命中 ${stats.matched} 条` +
        `（乱码跳过 ${stats.garbledSkipped}）`,
      { duration: 8000 },
    )
  } catch (e) {
    if (e instanceof MtoolTrsUnsupportedError) {
      message.error(e.message, { duration: 15000 })
    } else {
      message.error(`读取翻译文件失败: ${errText(e)}`, { duration: 10000 })
    }
  } finally {
    importing.value = false
  }
}

// ─── 生成补丁 ────────────────────────────────────────────────────────────────
const fontName = ref(pref.fontName || '')
const applying = ref(false)
const applyResult = ref<ApplySummary | null>(null)

async function runApply() {
  if (!gameDir.value || !workDir.value) {
    message.warning('请先选择游戏目录和工作目录')
    return
  }
  if (!matchedCount.value) {
    message.warning('还没有可用的译文')
    return
  }
  applying.value = true
  applyResult.value = null
  try {
    const res = await applyEnginePatch(
      gameDir.value,
      workDir.value,
      {
        entries: matched.value,
        fontName: fontName.value.trim() ? [fontName.value.trim()] : null,
      },
      pluginId.value,
    )
    applyResult.value = res
    message.success(`已生成补丁工件：写入 ${res.entries} 条译文`, { duration: 6000 })
    await refreshInstallState()
  } catch (e) {
    message.error(`生成补丁失败: ${errText(e)}`, { duration: 12000 })
  } finally {
    applying.value = false
  }
}

// ─── 安装 / 还原 ─────────────────────────────────────────────────────────────
const installing = ref(false)
const installReport = ref<InstallReport | null>(null)
const restoreReport = ref<RestoreReport | null>(null)
const installState = ref<InstallState | null>(null)

async function refreshInstallState() {
  if (!gameDir.value) {
    installState.value = null
    return
  }
  try {
    installState.value = await getEngineInstallState(gameDir.value)
  } catch {
    installState.value = null
  }
}

async function doInstall() {
  if (!applyResult.value) return
  const art = applyResult.value
  // WindowsDialog 点击取消时 Promise 会 reject（见 fn-component-gen 的 close 实现），
  // 这里用 try/catch 区分「取消」与「确认」，避免产生未处理的 rejection。
  try {
    await usePopupWindowsDialog({
      title: '确认安装补丁',
      width: 460,
      height: 'auto',
      showClose: false,
      content:
        `即将修改游戏目录：\n\n` +
        `+ 写入 ${art.plan.copy.map((c) => c.to).join('\n+ 写入 ')}\n` +
        (art.plan.ini
          ? `~ 把 ${art.plan.ini.file} 的 ${art.plan.ini.key}= 从 ${art.plan.ini.from ?? '(空)'} 改为 ${art.plan.ini.to}\n`
          : '') +
        `\n原文件会先备份到游戏目录，随时可以一键还原。\n` +
        `本方案依赖的前提：${art.plan.assumption || '未说明'}\n\n继续？`,
    })
  } catch {
    return
  }
  installing.value = true
  try {
    installReport.value = await installEnginePlan(gameDir.value, art.plan)
    message.success('补丁已安装，可以启动游戏验证')
    await refreshInstallState()
  } catch (e) {
    message.error(`安装失败: ${errText(e)}`, { duration: 12000 })
  } finally {
    installing.value = false
  }
}

async function doRestore() {
  try {
    await usePopupWindowsDialog({
      title: '确认还原',
      width: 420,
      height: 'auto',
      showClose: false,
      content: '还原会：恢复 Game.ini 的原始 Scripts= 值，并删除补丁写入的文件。\n\n继续？',
    })
  } catch {
    return
  }
  installing.value = true
  try {
    restoreReport.value = await restoreEnginePatch(gameDir.value)
    if (restoreReport.value.restored) message.success('已还原')
    else message.info('没有找到安装记录，无需还原')
    await refreshInstallState()
  } catch (e) {
    message.error(`还原失败: ${errText(e)}`, { duration: 12000 })
  } finally {
    installing.value = false
  }
}

// ─── 生命周期 ────────────────────────────────────────────────────────────────
onMounted(async () => {
  await refreshPlugins()
  // 本页可能先于布局挂载（或被「翻译」页独立嵌入），自己保证上下文已解析。
  // 优先级：刚启动的游戏 > 布局已经解析出的 > 上次手动选的目录。
  if (!engine.resolvedOnce.value) await engine.refresh()
  if (!engine.provider.value && gameDir.value && gameDir.value !== engine.gameDir.value) {
    await engine.setGameDir(gameDir.value)
  }
  if (gameDir.value) await refreshInstallState()
})

watch([gameDir, workDir, pluginId, mode, fontName], savePref)
</script>

<template>
  <div class="engine-tab h-full flex flex-col">
    <!-- 顶部（被嵌入到「翻译」页时隐藏） -->
    <div v-if="!embedded" class="en-header flex items-center justify-between px-5 py-2.5">
      <div class="header-title flex items-center gap-2">
        <span class="title-icon">⛭</span>
        <span class="title-text">引擎</span>
        <span class="title-hint">同一套界面，按引擎能力启用对应功能</span>
      </div>
      <div class="header-actions flex items-center gap-2">
        <span v-if="currentPlugin" class="plugin-chip">
          {{ engineLabel }} · {{ currentPlugin.id }}
        </span>
        <button class="tb-btn" :disabled="loadingPlugins" @click="refreshPlugins">
          <span class="btn-icon">↻</span>
          <span>{{ loadingPlugins ? '扫描中...' : '重扫插件' }}</span>
        </button>
      </div>
    </div>

    <div class="en-body flex-1 min-h-0 overflow-y-auto" :class="{ 'is-embedded': embedded }">
      <!-- ─── 1. 引擎与能力 ─── -->
      <section v-if="showProbe" class="en-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">①</span>
            <span>引擎与能力</span>
            <span v-if="engineLabel" class="section-count">{{ engineLabel }}</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <button class="tb-btn" @click="pickGameDir">
              <span class="btn-icon">📂</span>
              <span>选择游戏</span>
            </button>
            <button class="tb-btn tb-btn-primary" :disabled="!gameDir || probing" @click="runProbe">
              <span class="btn-icon">◇</span>
              <span>{{ probing ? '识别中...' : '重新识别' }}</span>
            </button>
          </div>
        </div>

        <div class="path-row">
          <span class="path-label">游戏目录</span>
          <span class="path-value" :class="{ empty: !gameDir }">{{ gameDir || '未选择' }}</span>
        </div>

        <!-- 没认出来：把所有引擎能力入口置灰，这里给出原因 -->
        <div v-if="resolvedOnce && !currentPlugin" class="empty-hint">
          {{ engineError || '没有插件认得这个目录' }}
        </div>

        <!-- 当前提供者 -->
        <div v-if="currentPlugin" class="provider-card">
          <div class="provider-head">
            <span class="provider-name">{{ currentPlugin.name }}</span>
            <span class="provider-ver">v{{ currentPlugin.version }}</span>
            <span class="provider-tag" :class="{ live: isLiveChannel }">
              {{ isLiveChannel ? '运行时注入' : '插件进程' }}
            </span>
          </div>
          <div class="provider-desc">{{ currentPlugin.description }}</div>
          <div class="provider-meta">
            <span class="meta-chip">{{ engineLabel }}</span>
            <span v-if="resolution?.variant" class="meta-chip">{{ resolution.variant }}</span>
            <span v-if="resolution?.confidence != null" class="meta-chip">
              置信度 {{ Math.round((resolution.confidence ?? 0) * 100) }}%
            </span>
          </div>
        </div>

        <!-- 能力矩阵：能做什么一眼看完，不用的入口在页签上已经置灰 -->
        <div v-if="engineFeatures.length" class="cap-block">
          <div class="cap-title">能力</div>
          <div class="cap-grid">
            <div
              v-for="f in engineFeatures"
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

        <!-- 已装插件 / 判定明细 -->
        <details class="fold">
          <summary>已装插件与识别明细（{{ plugins.length }} 个）</summary>
          <div v-if="plugins.length" class="plugin-list">
            <div
              v-for="p in plugins"
              :key="p.id"
              class="plugin-item"
              :class="{ active: p.id === currentPlugin?.id }"
            >
              <span class="plugin-name">{{ p.name }}</span>
              <span class="plugin-id">{{ p.id }} v{{ p.version }}</span>
              <span class="plugin-caps">{{ p.provides.join(' · ') || p.capabilities.join(' · ') }}</span>
            </div>
          </div>
          <div v-else-if="!loadingPlugins" class="empty-hint">
            没有发现外部插件。插件放到 <code>plugins/&lt;id&gt;/</code> 并用
            <code>plugin.json</code> 声明能力即可被发现。
          </div>

          <div v-if="rejected.length" class="rejected">
            <div class="rejected-title">{{ rejected.length }} 个插件被拒绝加载</div>
            <div v-for="r in rejected" :key="r.dir" class="rejected-row">
              <span class="rejected-dir">{{ r.dir }}</span>
              <span class="rejected-reason">{{ r.reason }}</span>
            </div>
          </div>

          <div v-if="reports.length" class="probe-list">
            <div v-for="r in reports" :key="r.pluginId" class="probe-row" :class="{ hit: r.matched }">
              <span class="probe-badge">{{ r.matched ? 'MATCH' : 'MISS' }}</span>
              <span class="probe-plugin">{{ r.pluginId }}</span>
              <span v-if="r.matched" class="probe-detail">
                {{ r.displayName || r.engineId }}
                <span class="probe-variant">{{ r.variant }}</span>
                <span v-if="r.confidence != null" class="probe-conf">
                  {{ Math.round((r.confidence ?? 0) * 100) }}%
                </span>
              </span>
              <span v-else class="probe-detail muted">{{ r.reason }}</span>
            </div>
            <div v-if="matchedReport?.evidence?.length" class="probe-evidence">
              <span v-for="(e, i) in matchedReport.evidence" :key="i" class="evidence-item">{{ e }}</span>
            </div>
          </div>
        </details>

        <!-- 运行时通道：翻译与编辑器走「翻译」页/页签，这里只说明分工 -->
        <div v-if="isLiveChannel" class="route-hint">
          运行时通道的实时翻译在「翻译」页，编辑器功能在各自页签；本页只负责识别与能力清单。
        </div>
      </section>

      <section v-if="showTranslate && !translateEnabled" class="en-section">
        <div class="empty-hint">
          {{
            !currentPlugin
              ? '还没有识别出引擎，先选择游戏目录。'
              : isLiveChannel
                ? '该引擎的翻译走运行时通道，请在「翻译」页使用实时翻译。'
                : '当前引擎没有文件翻译能力。'
          }}
        </div>
      </section>

      <!-- ─── 2. 取词 ─── -->
      <section v-if="translateEnabled" class="en-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">②</span>
            <span>取词（只读）</span>
            <span v-if="collectSummary" class="section-count">{{ collectSummary.total }} 条</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <select v-model="mode" class="en-select" title="取词范围">
              <option value="all">事件 + 数据表</option>
              <option value="events">仅事件正文</option>
              <option value="database">仅数据表</option>
              <option value="scripts">仅脚本清单</option>
            </select>
            <button class="tb-btn" @click="pickWorkDir">
              <span class="btn-icon">🗀</span>
              <span>工作目录</span>
            </button>
            <CheckTag
              v-model="includeNames"
              size="sm"
              label="含变量名"
              title="变量名/开关名是开发者内部命名，玩家看不到"
            />
            <button
              class="tb-btn tb-btn-primary"
              :disabled="!gameDir || collecting || !canCollect"
              @click="runCollect"
            >
              <span class="btn-icon">⤓</span>
              <span>{{ collecting ? '取词中...' : '开始取词' }}</span>
            </button>
          </div>
        </div>

        <div class="path-row">
          <span class="path-label">工作目录</span>
          <span class="path-value" :class="{ empty: !workDir }">
            {{ workDir || '未选择（不落盘，只在内存里统计）' }}
          </span>
          <button v-if="workDir" class="link-btn" @click="openPath(workDir)">打开</button>
        </div>

        <div v-if="collectSummary" class="result-panel">
          <div v-if="collectSummary.mode === 'scripts'" class="stat-grid">
            <span>脚本段 <b>{{ collectSummary.total }}</b></span>
            <span>已导出 <b>{{ collectSummary.written ?? 0 }}</b> 个 .rb</span>
          </div>
          <template v-else>
            <div class="stat-grid">
              <span>文件 <b>{{ collectSummary.files }}/{{ collectSummary.filesTotal }}</b></span>
              <span>条目 <b>{{ collectSummary.total }}</b></span>
              <span class="stat-ok">去重 <b>{{ collectSummary.unique }}</b></span>
              <span v-if="collectedTexts.length">可用于比对 <b>{{ collectedTexts.length }}</b></span>
            </div>
            <div v-if="topFields.length" class="field-chips">
              <span v-for="[f, n] in topFields" :key="f" class="field-chip">
                {{ f }} <b>{{ n }}</b>
              </span>
            </div>
            <div v-if="collectSummary.output" class="output-row">
              <span class="output-label">落盘</span>
              <span class="output-path">{{ collectSummary.output }}</span>
            </div>
          </template>

          <div v-if="collectSummary.failed?.length" class="failed-box">
            <div class="failed-title">{{ collectSummary.failed.length }} 个文件解析失败</div>
            <div v-for="(f, i) in collectSummary.failed.slice(0, 8)" :key="i" class="failed-row">{{ f }}</div>
            <div v-if="collectSummary.failed.length > 8" class="failed-row muted">
              还有 {{ collectSummary.failed.length - 8 }} 条…
            </div>
          </div>

          <div v-if="collectSummary.sample?.length" class="sample-table">
            <div class="sample-row sample-head">
              <span>字段</span>
              <span>原文</span>
              <span>来源</span>
            </div>
            <div v-for="(it, i) in collectSummary.sample" :key="i" class="sample-row">
              <span class="sample-field">{{ it.field }}<i v-if="it.code">/{{ it.code }}</i></span>
              <span class="sample-text" :title="it.text">{{ it.text }}</span>
              <span class="sample-source" :title="it.source">{{ it.source }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- ─── 3. 导入译文 ─── -->
      <section v-if="translateEnabled" class="en-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">③</span>
            <span>导入译文</span>
            <span v-if="matchedCount" class="section-count">命中 {{ matchedCount }}</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <CheckTag
              v-model="garbledStrip"
              size="sm"
              label="乱码剔除"
              title="默认整条丢弃乱码译文；开启后剔除乱码字符再用（会丢字）"
            />
            <button class="tb-btn" :disabled="importing || !collectedTexts.length" @click="pickTrsFile">
              <span class="btn-icon">Ｍ</span>
              <span>{{ importing ? '解析中...' : '选择翻译文件' }}</span>
            </button>
          </div>
        </div>

        <div v-if="!collectedTexts.length" class="empty-hint">
          先完成第 ② 步取词。命中率是拿「游戏里的原文」和「翻译文件的 key」逐条比出来的，
          没有原文就只能瞎猜。
        </div>

        <div v-if="resolveStats" class="result-panel">
          <div class="trs-head">
            <span class="trs-name">{{ importedInfo?.fileName }}</span>
            <span class="trs-tag">{{ importedInfo?.kind }}</span>
          </div>
          <div class="stat-grid">
            <span>文件条数 <b>{{ resolveStats.mtoolTotal }}</b></span>
            <span>游戏原文 <b>{{ resolveStats.gameTotal }}</b></span>
            <span class="stat-ok">命中 <b>{{ resolveStats.matched }}</b></span>
            <span class="stat-warn">乱码跳过 <b>{{ resolveStats.garbledSkipped }}</b></span>
          </div>
          <div class="stat-grid sub">
            <span>精确 {{ resolveStats.exact }}</span>
            <span>规范化 {{ resolveStats.normalized }}</span>
            <span>多行拼接 {{ resolveStats.composed }}</span>
            <span>去括号 {{ resolveStats.loose }}</span>
            <span v-if="resolveStats.garbledStripped">剔除后用 {{ resolveStats.garbledStripped }}</span>
          </div>
          <div v-if="resolveStats.missingSamples?.length" class="missing-box">
            <div class="missing-title">未命中样例（最多 {{ resolveStats.missingSamples.length }} 条）</div>
            <div v-for="(m, i) in resolveStats.missingSamples" :key="i" class="missing-row">{{ m }}</div>
          </div>
        </div>
      </section>

      <!-- ─── 4. 生成补丁 / 安装 ─── -->
      <section v-if="translateEnabled" class="en-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">④</span>
            <span>生成补丁并安装</span>
            <span v-if="applyResult" class="section-count">{{ applyResult.entries }} 条</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <input
              v-model="fontName"
              class="en-input font-input"
              placeholder="替换字体（留空 = 不改游戏字体）"
              :title="`留空最安全：游戏通常自己设了 Font.default_name。建议值：${applyResult?.fontSuggestion || 'MINGLAN'}`"
            />
            <button
              class="tb-btn tb-btn-primary"
              :disabled="!gameDir || !workDir || !matchedCount || applying || !canApply"
              @click="runApply"
            >
              <span class="btn-icon">⚒</span>
              <span>{{ applying ? '生成中...' : '生成补丁' }}</span>
            </button>
          </div>
        </div>

        <div v-if="applyResult" class="result-panel">
          <div class="stat-grid">
            <span>脚本段 <b>{{ applyResult.originalSegments }} → {{ applyResult.segments }}</b></span>
            <span>工件 <b>{{ Math.round(applyResult.artifactBytes / 1024) }} KB</b></span>
            <span>加载器 <b>{{ applyResult.loaderBytes }} B</b></span>
            <span>写入译文 <b>{{ applyResult.entries }}</b></span>
          </div>
          <div class="stat-grid sub">
            <span>输入 {{ applyResult.filter.input }}</span>
            <span>空值 {{ applyResult.filter.emptyValue }}</span>
            <span>与原文相同 {{ applyResult.filter.identical }}</span>
            <span class="stat-warn">乱码 {{ applyResult.filter.garbled }}</span>
            <span>超长 {{ applyResult.filter.tooLong }}</span>
            <span>字体 {{ applyResult.font || '未改' }}</span>
          </div>

          <div v-if="applyResult.overflow && applyResult.overflow.flagged" class="warn-box">
            <div class="warn-title">
              {{ applyResult.overflow.flagged }} 条译文明显长于原文，可能超出文本框
              <span class="warn-hint">
                （判定：≥ {{ applyResult.overflow.minWidth }} 列且超过原文
                {{ applyResult.overflow.ratio }} 倍；只提醒，没有截断）
              </span>
            </div>
            <div v-for="(s, i) in applyResult.overflow.samples" :key="i" class="warn-row">
              <span class="warn-w">{{ s.originalWidth }} → {{ s.translatedWidth }} 列</span>
              <span class="warn-text" :title="s.key">{{ s.key }}</span>
            </div>
          </div>

          <div class="plan-box">
            <div class="plan-title">安装会做什么</div>
            <div v-for="c in applyResult.plan.copy" :key="c.to" class="plan-row">
              <span class="plan-op">写入</span>
              <span class="plan-path">{{ c.to }}</span>
            </div>
            <div v-if="applyResult.plan.ini" class="plan-row">
              <span class="plan-op">修改</span>
              <span class="plan-path">
                {{ applyResult.plan.ini.file }} · {{ applyResult.plan.ini.key }}
                = {{ applyResult.plan.ini.from ?? '(空)' }} → {{ applyResult.plan.ini.to }}
              </span>
            </div>
            <div class="plan-row">
              <span class="plan-op">还原</span>
              <span class="plan-path">{{ applyResult.plan.restore.join(' / ') }}</span>
            </div>
            <div class="assumption">
              <span class="assumption-tag">前提</span>
              <span>{{ applyResult.plan.assumption }}</span>
            </div>
          </div>

          <div class="install-actions flex items-center gap-2">
            <button class="tb-btn tb-btn-primary" :disabled="installing" @click="doInstall">
              <span class="btn-icon">▶</span>
              <span>{{ installing ? '处理中...' : '安装到游戏' }}</span>
            </button>
            <button
              class="tb-btn tb-btn-warning"
              :disabled="installing"
              @click="doRestore"
            >
              <span class="btn-icon">↺</span>
              <span>还原</span>
            </button>
            <button class="tb-btn" @click="openPath(workDir)">
              <span class="btn-icon">🗀</span>
              <span>打开产物目录</span>
            </button>
          </div>

          <div class="verify-hint">
            <b>安装后怎么验证</b>：启动游戏看第一句对话 —— 中文 = 生效；仍是日文 =
            <code>Scripts=</code> 没被引擎采用（回落到磁盘这个前提不成立），点还原即可；
            启动报错 = 加载器在真机上出了语法问题，同样点还原，<b>不要手改 Game.ini</b>。
          </div>
        </div>

        <div v-if="installState" class="state-row" :class="{ on: installState.installed }">
          <span class="state-dot"></span>
          <span v-if="installState.installed">
            已安装（v{{ installState.manifest?.version }}，{{ installState.files.filter((f) => f.exists).length }}/{{ installState.files.length }} 个文件在位，ini 备份{{ installState.iniBackupExists ? '存在' : '缺失' }}）
          </span>
          <span v-else>当前未安装补丁</span>
        </div>

        <div v-if="installReport" class="report-box">
          <div class="report-title">安装结果</div>
          <div class="report-row">写入 {{ installReport.files.join(' / ') }}</div>
          <div class="report-row">
            {{ installReport.iniKey }}: {{ installReport.originalValue ?? '(空)' }} → {{ installReport.patchedValue }}
          </div>
          <div v-if="installReport.backup" class="report-row muted">备份 {{ installReport.backup }}</div>
          <div v-for="(w, i) in installReport.warnings" :key="i" class="report-row warn">{{ w }}</div>
        </div>

        <div v-if="restoreReport" class="report-box">
          <div class="report-title">还原结果</div>
          <div class="report-row">
            {{ restoreReport.restored ? '已还原' : '没有安装记录' }} ·
            ini {{ restoreReport.iniRestored ? '已恢复' : '未改动' }}
          </div>
          <div v-if="restoreReport.removed.length" class="report-row muted">
            删除 {{ restoreReport.removed.join(' / ') }}
          </div>
          <div v-for="(w, i) in restoreReport.warnings" :key="i" class="report-row warn">{{ w }}</div>
        </div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.engine-tab {
  background: var(--bg-color);
  color: var(--text-color);
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.en-header {
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, transparent 100%);
  flex-shrink: 0;
  border-bottom: 1px solid var(--color-border-purple-2);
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

.plugin-chip {
  font-size: 11px;
  color: var(--color-primary-light);
  background: rgba(147, 112, 219, 0.15);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 10px;
  padding: 2px 8px;
}

.en-body {
  padding: 12px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.en-section {
  background: var(--color-bg-deep);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 6px;
  padding: 12px 14px;
}

.section-head {
  margin-bottom: 10px;
}

.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-text-primary);
}

.section-icon {
  color: var(--color-primary-light);
  font-size: 13px;
}

.section-count {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

// ─── 按钮 ──────────────────────────────────────────────────────────────────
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
}

.tb-btn-warning {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.45);
  color: #fca5a5;
}

.btn-icon {
  font-size: 11px;
  line-height: 1;
}

.link-btn {
  background: transparent;
  border: none;
  color: var(--color-primary-light);
  font-size: 11px;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

// ─── 表单 ──────────────────────────────────────────────────────────────────
.en-select,
.en-input {
  height: 28px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 8px;
  outline: none;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.en-select {
  cursor: pointer;
  min-width: 120px;
}

.en-input {
  font-family: ui-monospace, Consolas, monospace;
}

.font-input {
  width: 200px;
}

// ─── 路径行 ────────────────────────────────────────────────────────────────
.path-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  font-size: 11px;
}

.path-label {
  flex-shrink: 0;
  color: var(--text-color-3);
}

.path-value {
  flex: 1;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-text-primary);
  word-break: break-all;

  &.empty {
    color: var(--text-color-3);
    font-style: italic;
  }
}

// ─── 插件列表 ──────────────────────────────────────────────────────────────
.plugin-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 8px;
}

.plugin-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;

  input {
    accent-color: var(--color-primary-light);
  }

  &.active {
    border-color: var(--color-border-pink);
    background: rgba(255, 143, 163, 0.08);
  }
}

.plugin-name {
  color: var(--color-text-primary);
  font-weight: 600;
}

.plugin-id,
.plugin-caps {
  font-size: 11px;
  color: var(--text-color-3);
  font-family: ui-monospace, Consolas, monospace;
}

.plugin-caps {
  margin-left: auto;
}

.rejected {
  margin-top: 8px;
  font-size: 11px;
  color: #fca5a5;

  summary {
    cursor: pointer;
  }
}

.rejected-row {
  display: flex;
  gap: 8px;
  padding: 3px 0;
  border-bottom: 1px dashed rgba(239, 68, 68, 0.2);
}

.rejected-dir {
  flex-shrink: 0;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
}

.rejected-reason {
  word-break: break-all;
}

// ─── 探测结果 ──────────────────────────────────────────────────────────────
.probe-list {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.probe-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 4px;
  background: rgba(147, 112, 219, 0.06);

  &.hit {
    background: rgba(34, 197, 94, 0.08);
  }
}

.probe-badge {
  flex-shrink: 0;
  font-size: 9px;
  font-weight: 700;
  letter-spacing: 0.5px;
  padding: 1px 5px;
  border-radius: 3px;
  background: rgba(239, 68, 68, 0.2);
  color: #fca5a5;

  .probe-row.hit & {
    background: rgba(34, 197, 94, 0.2);
    color: #86efac;
  }
}

.probe-plugin {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-2);
}

.probe-detail {
  color: var(--color-text-primary);

  &.muted {
    color: var(--text-color-3);
  }
}

.probe-variant {
  margin-left: 6px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-primary-light);
}

.probe-conf {
  margin-left: 6px;
  color: var(--text-color-3);
}

.probe-evidence {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.evidence-item {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.1);
  border-radius: 3px;
  padding: 1px 6px;
}

// ─── 结果面板 ──────────────────────────────────────────────────────────────
.result-panel {
  margin-top: 8px;
  padding: 8px 10px;
  background: rgba(147, 112, 219, 0.07);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stat-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  font-size: 11px;
  color: var(--text-color-2);
  font-variant-numeric: tabular-nums;

  b {
    color: var(--color-text-primary);
    font-weight: 600;
  }

  &.sub {
    font-size: 10px;
    color: var(--text-color-3);
  }
}

.stat-ok b {
  color: #86efac;
}

.stat-warn b {
  color: #fbbf24;
}

.field-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.field-chip {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.14);
  border-radius: 3px;
  padding: 1px 6px;

  b {
    color: var(--color-text-primary);
  }
}

.output-row {
  display: flex;
  gap: 8px;
  font-size: 10px;
}

.output-label {
  color: var(--text-color-3);
}

.output-path {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-2);
  word-break: break-all;
}

.failed-box,
.missing-box,
.warn-box {
  padding: 6px 8px;
  border-radius: 4px;
  font-size: 11px;
}

.failed-box {
  background: rgba(239, 68, 68, 0.08);
  border: 1px solid rgba(239, 68, 68, 0.25);
  color: #fca5a5;
}

.missing-box {
  background: rgba(147, 112, 219, 0.08);
  border: 1px solid var(--color-border-purple-2);
  color: var(--text-color-3);
}

.warn-box {
  background: rgba(251, 191, 36, 0.08);
  border: 1px solid rgba(251, 191, 36, 0.3);
  color: #fcd34d;
}

.failed-title,
.missing-title,
.warn-title {
  font-weight: 600;
  margin-bottom: 3px;
}

.failed-row,
.missing-row,
.warn-row {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  word-break: break-all;
  padding: 1px 0;
}

.warn-hint {
  font-weight: 400;
  color: var(--text-color-3);
  margin-left: 6px;
}

.warn-w {
  color: #fbbf24;
  margin-right: 8px;
}

// ─── 样例表 ────────────────────────────────────────────────────────────────
.sample-table {
  margin-top: 2px;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  max-height: 30vh;
  overflow-y: auto;
}

.sample-row {
  display: grid;
  grid-template-columns: 110px 1fr 180px;
  gap: 8px;
  padding: 4px 8px;
  font-size: 11px;
  border-bottom: 1px solid rgba(147, 112, 219, 0.1);

  &:last-child {
    border-bottom: none;
  }
}

.sample-head {
  position: sticky;
  top: 0;
  background: rgba(147, 112, 219, 0.18);
  font-size: 10px;
  font-weight: 600;
  color: var(--text-color-2);
}

.sample-field {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--color-primary-light);

  i {
    color: var(--text-color-3);
    font-style: normal;
  }
}

.sample-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-text-primary);
}

.sample-source {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  color: var(--text-color-3);
}

// ─── 译文文件信息 ──────────────────────────────────────────────────────────
.trs-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.trs-name {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
  word-break: break-all;
}

.trs-tag {
  font-size: 10px;
  color: var(--color-primary-light);
  background: rgba(147, 112, 219, 0.2);
  border-radius: 8px;
  padding: 0 6px;
}

// ─── 安装计划 ──────────────────────────────────────────────────────────────
.plan-box {
  border-top: 1px dashed var(--color-border-purple-2);
  padding-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
}

.plan-title {
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 2px;
}

.plan-row {
  display: flex;
  gap: 8px;
}

.plan-op {
  flex-shrink: 0;
  width: 32px;
  color: var(--text-color-3);
}

.plan-path {
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-2);
  word-break: break-all;
}

.assumption {
  margin-top: 4px;
  padding: 5px 8px;
  background: rgba(251, 191, 36, 0.08);
  border-radius: 3px;
  font-size: 10px;
  color: #fcd34d;
  line-height: 1.5;
}

.assumption-tag {
  font-weight: 700;
  margin-right: 6px;
}

.install-actions {
  margin-top: 4px;
}

.verify-hint {
  margin-top: 4px;
  padding: 6px 8px;
  background: rgba(147, 112, 219, 0.08);
  border-left: 2px solid var(--color-primary-light);
  border-radius: 3px;
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-color-3);

  b {
    color: var(--color-text-primary);
  }

  code {
    font-family: ui-monospace, Consolas, monospace;
    color: var(--color-primary-light);
  }
}

// ─── 安装状态 / 报告 ───────────────────────────────────────────────────────
.state-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  font-size: 11px;
  color: var(--text-color-3);
}

.state-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-color-3);

  .state-row.on & {
    background: #4ade80;
    box-shadow: 0 0 6px rgba(74, 222, 128, 0.6);
  }
}

.report-box {
  margin-top: 8px;
  padding: 8px 10px;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  background: var(--color-bg-input);
  font-size: 11px;
}

.report-title {
  font-weight: 600;
  color: var(--color-text-primary);
  margin-bottom: 4px;
}

.report-row {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  color: var(--text-color-2);
  word-break: break-all;
  padding: 1px 0;

  &.muted {
    color: var(--text-color-3);
  }

  &.warn {
    color: #fbbf24;
  }
}

.empty-hint {
  padding: 10px 12px;
  font-size: 11px;
  line-height: 1.6;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.06);
  border: 1px dashed var(--color-border-purple-2);
  border-radius: 4px;

  code {
    font-family: ui-monospace, Consolas, monospace;
    color: var(--color-primary-light);
  }
}

// ─── 引擎 / 提供者 / 能力矩阵 ──────────────────────────────────────────────
.en-body.is-embedded {
  padding: 12px 14px 20px;
}

.provider-card {
  margin-top: 8px;
  padding: 10px 12px;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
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
  color: var(--color-text-primary);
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
  margin-top: 6px;
}

.meta-chip {
  font-size: 10px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--text-color-3);
  background: rgba(255, 255, 255, 0.05);
  border-radius: 3px;
  padding: 1px 6px;
}

.cap-block {
  margin-top: 10px;
}

.cap-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-color-2);
  margin-bottom: 6px;
}

.cap-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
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

.route-hint {
  margin-top: 10px;
  padding: 7px 10px;
  border-left: 2px solid var(--color-primary-light);
  border-radius: 3px;
  background: rgba(147, 112, 219, 0.07);
  font-size: 10px;
  line-height: 1.6;
  color: var(--text-color-3);
}

.fold {
  margin-top: 10px;
  font-size: 11px;
  color: var(--text-color-3);

  summary {
    cursor: pointer;
    padding: 3px 0;
    user-select: none;
  }
}

.rejected-title {
  font-size: 11px;
  color: #fca5a5;
  margin: 6px 0 2px;
}

.muted {
  color: var(--text-color-3);
}
</style>
