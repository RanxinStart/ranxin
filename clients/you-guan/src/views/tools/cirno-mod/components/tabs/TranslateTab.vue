<script setup lang="ts">
// Translate Tab - 翻译工作台
// 三大功能：导出文本 JSON / 导入文本 JSON / 文本处理中间件（含实时文本捕获日志）
import { onActivated, onDeactivated, onBeforeUnmount } from 'vue'
import { invoke } from '@tauri-apps/api/core'
import { useMessage } from 'naive-ui'
import { save, open } from '@tauri-apps/plugin-dialog'
import { writeTextFile, readTextFile, readFile } from '@tauri-apps/plugin-fs'
import CheckTag from '@/components/CheckTag/CheckTag.vue'
import EngineTab from './EngineTab.vue'
import { useEngineContext } from '../../composables/useEngineContext'
import { useCirnoData } from '../../composables/useCirnoData'
import {
  detectMtoolFileKind,
  parseMtoolTrs,
  parseMtoolTrsBin,
  toMtoolTrs,
  toManualTransFile,
  resolveEntries,
  detectGarbled,
  MtoolTrsUnsupportedError,
  type MtoolResolveStats,
} from '../../utils/mtoolTrs'
import type {
  TranslationMap,
  TextProcessingRule,
  TextRuleType,
  TextProcessResult,
  TranslationImportResult,
  TranslationExportDetail,
  MtoolImportSummary,
  CaptureLogEntry,
  CaptureConfig,
} from '../../types'

const message = useMessage()
const { connectionStatus, pushLog } = useCirnoData()
const engine = useEngineContext()

/**
 * 当前引擎是否需要走文件翻译（VX Ace 这类没有运行时注入通道的引擎）。
 * 有 `translate.live` 的引擎（MV/MZ）走下面原有的实时翻译 UI —— 判据是能力，
 * 不是"谁是内置插件"。
 */
const pluginTranslate = computed(() => !engine.has('translate.live') && engine.has('translate.file'))
const isConnected = computed(() => connectionStatus.value === 'connected')

// 获取游戏目录路径（用于文件对话框默认目录）
let cachedGameDir: string | null = null
async function getGameDir(): Promise<string | null> {
  if (cachedGameDir !== null) return cachedGameDir
  if (!isConnected.value) return null
  try {
    const res = await invoke<{ gameDir: string; wwwDir: string }>('cirno_get_game_path')
    cachedGameDir = res?.gameDir || null
  } catch {
    cachedGameDir = null
  }
  return cachedGameDir
}

// ─── 导出 ────────────────────────────────────────────────────────────────────
const exportScope = ref<'all' | 'current'>('all')
const exporting = ref(false)
const exportMap = ref<TranslationMap>({})
const exportError = ref('')
/** 变量名/开关名默认不收集（噪声大、玩家看不到），需要时手动勾选 */
const includeNames = ref(false)
/** 分级：原文 → P0/P1/P2（0 表示旧注入脚本不提供） */
const priorityMap = ref<Record<string, string>>({})
const priorityCounts = ref<Record<string, number>>({ P0: 0, P1: 0, P2: 0 })

// 导出预览列表（扁平对象转数组，便于 v-for）
const exportList = computed(() =>
  Object.entries(exportMap.value).map(([path, value]) => ({ path, value }))
)

async function doExport() {
  if (!isConnected.value) return
  exporting.value = true
  try {
    let data: TranslationMap = {}
    try {
      // 新端点：带回分级信息
      const detail = await invoke<TranslationExportDetail>('cirno_translate_export_detail', {
        scope: exportScope.value,
        names: includeNames.value,
      })
      data = detail?.text || {}
      priorityMap.value = (detail?.priority || {}) as Record<string, string>
      priorityCounts.value = detail?.counts || { P0: 0, P1: 0, P2: 0 }
    } catch (e) {
      // 旧注入脚本没有该端点 → 退回原端点（保持向后兼容）
      const errStr = String(e)
      if (!errStr.includes('unknown path') && !errStr.includes('404')) throw e
      data = await invoke<TranslationMap>('cirno_translate_export', {
        scope: exportScope.value,
      })
      priorityMap.value = {}
      priorityCounts.value = { P0: 0, P1: 0, P2: 0 }
    }
    exportMap.value = data || {}
    exportError.value = ''
    const count = Object.keys(exportMap.value).length
    pushLog('INFO', '导出', `翻译文本 (${count} 条)`, 'success')
    message.success(`已导出 ${count} 条文本，可下载或直接编辑后导入`)
  } catch (e) {
    const errStr = String(e)
    let hint = ''
    if (errStr.includes('unknown path') || errStr.includes('unknown')) {
      hint = '（cirno-mod.js 未更新，请重启游戏以注入新脚本）'
    } else if (errStr.includes('读取') || errStr.includes('连接') || errStr.includes('timeout')) {
      hint = '（可能是 HTTP 超时，请先用「仅当前地图」试一次）'
    }
    message.error(`导出失败: ${errStr}${hint}`, { duration: 8000 })
    pushLog('ERROR', '导出', '翻译文本', `fail: ${errStr}`)
    exportError.value = errStr + hint
  } finally {
    exporting.value = false
  }
}

/**
 * 导出格式固定为 MTool ManualTransFile（扁平 `{原文: 译文}`），界面上不再给选项。
 *
 * 为什么只留一个：YouGuan 扁平表 / trsNdata 包装 / ManualTransFile 三者本质是
 * 同一张键值表，多一个下拉框只是让人在点「下载」前多犹豫一次。挑 ManualTransFile
 * 是因为它是 MTool 和其他工具真正读写的那个 —— 没有包装层、不会随版本漂移，
 * 任何 JSON 编辑器都能直接改，改完还能走「选择 JSON」原样导回来。
 *
 * 其余两个分支保留（`youguan` / `mtool`），需要恢复多选时把这里改回 ref、
 * 把下拉框放回工具栏即可，逻辑不用动。
 */
const exportFormat: 'youguan' | 'mtool' | 'manual' = 'manual'

async function downloadJson() {
  const keys = Object.keys(exportMap.value)
  if (!keys.length) {
    message.warning('暂无可导出的文本，请先导出')
    return
  }

  // 键集合固定取「本次从游戏里导出的原文」，译文按 key 从导入区取。
  // 不能直接导出导入区：用户可能刚导过别的游戏的翻译文件，
  // 那样会得到一份 key 根本不属于当前游戏的表。
  const out: Record<string, string> = {}
  let filled = 0
  for (const k of keys) {
    // 导入区的译文优先；为空时退回导出结果自带的（可能是空串）
    const fromImport = importMap.value[k]
    const v =
      typeof fromImport === 'string' && fromImport.trim()
        ? fromImport
        : (exportMap.value[k] ?? '')
    out[k] = typeof v === 'string' ? v : ''
    if (out[k].trim()) filled++
  }

  let json = ''
  if (exportFormat === 'youguan') {
    json = JSON.stringify(out, null, 2)
  } else if (exportFormat === 'mtool') {
    // gameTitle 留空与实测原件一致（trsNdata.json 里就是 ""）
    json = toMtoolTrs(out)
  } else {
    json = toManualTransFile(out)
  }

  const defaultName =
    exportFormat === 'mtool'
      ? 'trsNdata.json'
      : exportFormat === 'manual'
        ? 'ManualTransFile.json'
        : `cirno-translate-${Date.now()}.json`

  try {
    // 默认保存到游戏目录
    const defaultDir = await getGameDir()
    const path = await save({
      title: '保存翻译文件',
      defaultPath: defaultDir ? `${defaultDir}/${defaultName}` : defaultName,
      filters: [{ name: 'JSON', extensions: ['json'] }],
    })
    if (!path) return
    await writeTextFile(path, json)
    message.success(
      filled
        ? `已保存 ${keys.length} 条（其中 ${filled} 条带译文）→ ${path}`
        : `已保存 ${keys.length} 条待填模板 → ${path}（译文列交给翻译工具填）`,
      { duration: 6000 },
    )
    pushLog('INFO', '下载', `翻译文件 (${keys.length} 条 / 已填 ${filled})`, `success → ${path}`)
  } catch (e) {
    message.error(`保存失败: ${e}`)
  }
}

// ─── 导入 ────────────────────────────────────────────────────────────────────
const importMap = ref<TranslationMap>({})
const importSearch = ref('')
const importing = ref(false)

// 导入列表（扁平对象转数组，便于 v-for + 搜索过滤）
const importList = computed(() =>
  Object.entries(importMap.value).map(([path, value]) => ({ path, value }))
)

const filteredImportList = computed(() => {
  const kw = importSearch.value.trim().toLowerCase()
  if (!kw) return importList.value
  return importList.value.filter(
    (e) => e.path.toLowerCase().includes(kw) || e.value.toLowerCase().includes(kw)
  )
})

const importStats = computed(() => {
  const total = Object.keys(importMap.value).length
  return { total }
})

// 兼容旧格式（TranslationEntry[]）和新格式（TranslationMap）
function normalizeImportData(data: any): TranslationMap {
  if (Array.isArray(data)) {
    const map: TranslationMap = {}
    for (const e of data) {
      if (e.path) map[e.path] = e.translated || e.original || ''
    }
    return map
  }
  if (typeof data === 'object' && data !== null) {
    return data as TranslationMap
  }
  return {}
}

async function pickImportFile() {
  try {
    // 默认打开游戏目录
    const defaultDir = await getGameDir()
    const path = await open({
      title: '选择翻译 JSON 文件',
      defaultPath: defaultDir || undefined,
      filters: [{ name: 'JSON', extensions: ['json'] }],
      multiple: false,
    })
    if (!path || Array.isArray(path)) return
    const content = await readTextFile(path as string)
    const data = normalizeImportData(JSON.parse(content))
    const count = Object.keys(data).length
    if (!count) {
      message.error('文件格式错误：需要 { "原文": "译文", ... } 键值对')
      return
    }
    importMap.value = data
    message.success(`已加载 ${count} 条翻译`)
  } catch (e) {
    message.error(`读取文件失败: ${e}`)
  }
}

// ─── MTool 导入 ──────────────────────────────────────────────────────────────
const mtoolInfo = ref<MtoolImportSummary | null>(null)
const mtoolStats = ref<MtoolResolveStats | null>(null)
const mtoolLoading = ref(false)
/** 乱码条目处理：默认整条丢弃；开启后剔除乱码字符再用（会丢字，实验） */
const garbledStrip = ref(false)

async function pickMtoolFile() {
  if (mtoolLoading.value) return
  try {
    const defaultDir = await getGameDir()
    const path = await open({
      title: '选择 MTool 翻译文件',
      defaultPath: defaultDir || undefined,
      filters: [{ name: 'MTool 翻译', extensions: ['json', 'bin'] }],
      multiple: false,
    })
    if (!path || Array.isArray(path)) return
    const filePath = path as string
    mtoolLoading.value = true

    const bytes = await readFile(filePath)
    const kind = detectMtoolFileKind(bytes, filePath)
    const fileName = filePath.split(/[\\/]/).pop() || filePath

    let file
    if (kind === 'trsDataBin' || kind === 'trsDataJson') {
      // 编码容器：解析不了会抛 MtoolTrsUnsupportedError（下面统一提示）
      file = parseMtoolTrsBin(bytes)
    } else {
      file = parseMtoolTrs(new TextDecoder('utf-8', { fatal: false }).decode(bytes))
    }

    // 命中率必须拿「游戏侧 key」来算，没有导出过就先导一次
    if (!exportList.value.length) {
      message.info('正在读取游戏内文本用于比对...')
      await doExport()
    }
    const gameKeys = Object.keys(exportMap.value)
    if (!gameKeys.length) {
      message.warning('未能读取游戏文本（未连接或导出失败），导入的翻译无法计算命中率')
    }

    const { result, stats } = resolveEntries(gameKeys, file.entries, {
      garbledPolicy: garbledStrip.value ? 'strip' : 'skip',
    })
    let garbledInFile = 0
    for (const k of Object.keys(file.entries)) {
      if (file.entries[k] && detectGarbledRatio(file.entries[k]) > 0.02) garbledInFile++
    }

    importMap.value = result
    mtoolStats.value = stats
    mtoolInfo.value = {
      fileName,
      kind,
      total: stats.mtoolTotal,
      garbledInFile,
    }

    message.success(
      `已加载 ${fileName}：${stats.mtoolTotal} 条 → 命中 ${stats.matched} 条` +
        `（乱码跳过 ${stats.garbledSkipped}）`,
      { duration: 6000 },
    )
    pushLog('INFO', '导入 MTool', `${fileName} 命中 ${stats.matched}/${stats.mtoolTotal}`, 'success')
  } catch (e) {
    if (e instanceof MtoolTrsUnsupportedError) {
      message.error(e.message, { duration: 12000 })
      pushLog('ERROR', '导入 MTool', '编码容器不支持', 'fail')
    } else {
      message.error(`读取 MTool 文件失败: ${e}`, { duration: 8000 })
      pushLog('ERROR', '导入 MTool', String(e), 'fail')
    }
  } finally {
    mtoolLoading.value = false
  }
}

/** 乱码比例（仅用于统计文件内的乱码条目数） */
function detectGarbledRatio(s: string): number {
  return detectGarbled(s).ratio
}

// 把导出的键值对复制到导入区编辑（值即译文，用户可修改）
function copyExportToImport() {
  const keys = Object.keys(exportMap.value)
  if (!keys.length) {
    message.warning('请先导出文本')
    return
  }
  importMap.value = { ...exportMap.value }
  message.success(`已复制 ${keys.length} 条到导入区`)
}

async function applyImport() {
  const count = Object.keys(importMap.value).length
  if (!count) {
    message.warning('没有可导入的翻译')
    return
  }
  importing.value = true
  try {
    const res = await invoke<TranslationImportResult>('cirno_translate_import', {
      translations: JSON.stringify(importMap.value),
    })
    message.success(`已应用 ${res.applied}/${res.total} 条翻译到游戏内存`)
    pushLog('INFO', '导入', `翻译文本 (${res.applied}/${res.total})`, 'success')
    // 应用后刷新存储状态
    await refreshStoredStatus()
  } catch (e) {
    message.error(`导入失败: ${e}`)
    pushLog('ERROR', '导入', '翻译文本', 'fail')
  } finally {
    importing.value = false
  }
}

// ─── 翻译持久化状态 ──────────────────────────────────────────────────────────
const storedStatus = ref<{ hasStored: boolean; storedCount: number }>({ hasStored: false, storedCount: 0 })
const clearing = ref(false)

async function refreshStoredStatus() {
  if (!isConnected.value) return
  try {
    const s = await invoke<{ hasStored: boolean; storedCount: number }>('cirno_translate_get_status')
    storedStatus.value = { hasStored: !!s.hasStored, storedCount: s.storedCount || 0 }
  } catch {
    // 静默
  }
}

async function clearStoredTranslation() {
  clearing.value = true
  try {
    await invoke('cirno_translate_clear')
    message.success('已取消翻译自动应用')
    pushLog('INFO', '清除翻译', '取消自动应用', 'success')
    await refreshStoredStatus()
  } catch (e) {
    message.error(`清除失败: ${e}`)
    pushLog('ERROR', '清除翻译', '', `fail: ${e}`)
  } finally {
    clearing.value = false
  }
}

// ─── 中间件（文本处理规则） ────────────────────────────────────────────────────
const rules = ref<TextProcessingRule[]>([])
const ruleTypeOptions: { label: string; value: TextRuleType }[] = [
  { label: '替换', value: 'replace' },
  { label: '正则', value: 'regex' },
  { label: '大写', value: 'uppercase' },
  { label: '小写', value: 'lowercase' },
  { label: '去空白', value: 'trim' },
]
const middlewareText = ref('')
const middlewareResult = ref('')
const processing = ref(false)

function addRule() {
  rules.value.push({ type: 'replace', from: '', replacement: '' })
}

function removeRule(idx: number) {
  rules.value.splice(idx, 1)
}

async function loadRules() {
  if (!isConnected.value) return
  try {
    const r = await invoke<TextProcessingRule[]>('cirno_translate_get_rules')
    rules.value = Array.isArray(r) ? r : []
  } catch {
    // 静默失败
  }
}

async function saveRules() {
  if (!isConnected.value) return
  try {
    await invoke('cirno_translate_set_rules', { rules: JSON.stringify(rules.value) })
    message.success('规则已保存到游戏')
    pushLog('INFO', '保存', `中间件规则 (${rules.value.length} 条)`, 'success')
  } catch (e) {
    message.error(`保存失败: ${e}`)
  }
}

async function testProcess() {
  if (!middlewareText.value) {
    message.warning('请输入测试文本')
    return
  }
  processing.value = true
  try {
    const payload = JSON.stringify({
      text: middlewareText.value,
      rules: rules.value,
    })
    const res = await invoke<TextProcessResult>('cirno_translate_process', { payload })
    middlewareResult.value = res.processed
  } catch (e) {
    message.error(`处理失败: ${e}`)
  } finally {
    processing.value = false
  }
}

// ─── 实时文本捕获日志 ──────────────────────────────────────────────────────────
// hook Game_Message.prototype.add 捕获游戏输出的对话文本
// 如果设置了中间件规则，日志中显示处理后的文本
const captureLogs = ref<CaptureLogEntry[]>([])
const showLogs = ref(false)
const loadingLogs = ref(false)
const liveReplace = ref(false)
let logRefreshTimer: number | null = null

async function loadLogs() {
  if (!isConnected.value) return
  loadingLogs.value = true
  try {
    const logs = await invoke<CaptureLogEntry[]>('cirno_translate_get_logs')
    captureLogs.value = logs || []
  } catch (e) {
    message.error(`加载日志失败: ${e}`)
  } finally {
    loadingLogs.value = false
  }
}

async function clearLogs() {
  if (!isConnected.value) return
  try {
    await invoke('cirno_translate_clear_logs')
    captureLogs.value = []
    message.success('日志已清空')
  } catch (e) {
    message.error(`清空失败: ${e}`)
  }
}

async function toggleLiveReplace() {
  if (!isConnected.value) return
  try {
    const res = await invoke<CaptureConfig>('cirno_translate_toggle_capture')
    liveReplace.value = res.liveReplace
    message.success(liveReplace.value ? '实时替换已开启（游戏内显示处理后的文本）' : '实时替换已关闭')
  } catch (e) {
    message.error(`切换失败: ${e}`)
  }
}

async function loadCaptureConfig() {
  if (!isConnected.value) return
  try {
    const res = await invoke<CaptureConfig>('cirno_translate_get_capture_config')
    liveReplace.value = res.liveReplace
  } catch {
    // 静默失败
  }
}

function startLogAutoRefresh() {
  stopLogAutoRefresh()
  logRefreshTimer = window.setInterval(() => {
    if (showLogs.value && isConnected.value) loadLogs()
  }, 2000)
}

function stopLogAutoRefresh() {
  if (logRefreshTimer != null) {
    clearInterval(logRefreshTimer)
    logRefreshTimer = null
  }
}

async function toggleLogs() {
  showLogs.value = !showLogs.value
  if (showLogs.value) {
    await loadLogs()
    startLogAutoRefresh()
  } else {
    stopLogAutoRefresh()
  }
}

function formatLogTime(iso: string): string {
  try {
    const d = new Date(iso)
    const p = (n: number) => String(n).padStart(2, '0')
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
  } catch {
    return iso
  }
}

// ─── 生命周期 ────────────────────────────────────────────────────────────────
onMounted(() => {
  if (isConnected.value) {
    loadRules()
    loadCaptureConfig()
  }
})

onActivated(() => {
  if (isConnected.value) {
    loadRules()
    loadCaptureConfig()
    refreshStoredStatus()
  }
})

onDeactivated(() => {
  stopLogAutoRefresh()
})

onBeforeUnmount(() => {
  stopLogAutoRefresh()
})
</script>

<template>
  <!-- 非内置引擎：翻译就是插件提供的一套取词/导入/生成补丁流程，这里直接复用 -->
  <EngineTab v-if="pluginTranslate" mode="translate" embedded />
  <div v-else class="translate-tab h-full flex flex-col">
    <div v-if="!isConnected" class="disconnected-banner">
      未连接到游戏，请先在工具栏连接
    </div>

    <!-- 顶部工具栏 -->
    <div class="tr-header flex items-center justify-between px-5 py-2.5 border-b border-[var(--color-border-purple-2)]">
      <div class="header-title flex items-center gap-2">
        <span class="title-icon">⌨</span>
        <span class="title-text">翻译工作台</span>
        <span class="title-hint">导出 / 导入 / 中间件</span>
      </div>
    </div>

    <!-- 主体：三栏滚动 -->
    <div class="tr-body flex-1 min-h-0 overflow-y-auto">
      <!-- ─── 导出区 ─── -->
      <section class="tr-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">⤓</span>
            <span>导出文本</span>
            <span v-if="exportList.length" class="section-count">{{ exportList.length }} 条</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <select v-model="exportScope" class="tr-select">
              <option value="all">全部地图</option>
              <option value="current">仅当前地图</option>
            </select>
            <span class="format-chip" title="扁平 {原文: 译文}，MTool 与其他工具可直接读写">
              ManualTransFile.json
            </span>
            <CheckTag
              v-model="includeNames"
              size="sm"
              label="含变量名"
              title="变量名/开关名噪声大，默认不收集"
            />
            <button class="tb-btn tb-btn-primary" :disabled="!isConnected || exporting" @click="doExport">
              <span class="btn-icon">↻</span>
              <span>{{ exporting ? '导出中...' : '导出' }}</span>
            </button>
            <button
              class="tb-btn"
              :disabled="!exportList.length"
              title="下载为 ManualTransFile（扁平 JSON，译文列取导入区已填内容）"
              @click="downloadJson"
            >
              <span class="btn-icon">⤓</span>
              <span>下载</span>
            </button>
          </div>
        </div>
        <div v-if="priorityMap && Object.keys(priorityMap).length" class="priority-bar">
          <span class="priority-item">P0 剧情 {{ priorityCounts.P0 || 0 }}</span>
          <span class="priority-item">P1 道具技能状态 {{ priorityCounts.P1 || 0 }}</span>
          <span class="priority-item">P2 敌人敌群 {{ priorityCounts.P2 || 0 }}</span>
        </div>
        <div v-if="exportList.length" class="section-preview">
          <div class="preview-table">
            <div class="preview-row preview-head">
              <span class="col-path">原文</span>
              <span class="col-val">译文（待填）</span>
            </div>
            <div v-for="e in exportList.slice(0, 200)" :key="e.path" class="preview-row">
              <span class="col-path" :title="e.path">{{ e.path }}</span>
              <span class="col-val" :title="e.value">{{ e.value }}</span>
            </div>
          </div>
          <div v-if="exportList.length > 200" class="preview-more">
            还有 {{ exportList.length - 200 }} 条未显示，点击「下载」查看全部
          </div>
        </div>
        <div v-if="exportError" class="export-error">
          <span class="err-icon">!</span>
          <span class="err-text">{{ exportError }}</span>
          <button class="err-close" @click="exportError = ''">✕</button>
        </div>
      </section>

      <!-- ─── 导入区 ─── -->
      <section class="tr-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">⤒</span>
            <span>导入文本</span>
            <span v-if="importStats.total" class="section-count">{{ importStats.total }} 条</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <button class="tb-btn" @click="pickImportFile">
              <span class="btn-icon">📂</span>
              <span>选择 JSON</span>
            </button>
            <CheckTag
              v-model="garbledStrip"
              size="sm"
              label="乱码剔除"
              title="默认整条丢弃乱码译文；开启后剔除乱码字符再用（会丢字）"
            />
            <button class="tb-btn" :disabled="mtoolLoading" @click="pickMtoolFile">
              <span class="btn-icon">Ｍ</span>
              <span>{{ mtoolLoading ? '解析中...' : '导入 MTool' }}</span>
            </button>
            <button class="tb-btn" :disabled="!exportList.length" @click="copyExportToImport">
              <span class="btn-icon">⎘</span>
              <span>从导出复制</span>
            </button>
            <button class="tb-btn tb-btn-primary" :disabled="!isConnected || !importStats.total || importing" @click="applyImport">
              <span class="btn-icon">▶</span>
              <span>{{ importing ? '应用中...' : '应用翻译' }}</span>
            </button>
            <button
              v-if="storedStatus.hasStored"
              class="tb-btn tb-btn-warning"
              :disabled="clearing || !isConnected"
              @click="clearStoredTranslation"
            >
              <span class="btn-icon">✕</span>
              <span>取消自动应用</span>
            </button>
          </div>
        </div>

        <div v-if="storedStatus.hasStored" class="stored-banner">
          已存储 {{ storedStatus.storedCount }} 条翻译，切换地图时自动重新应用
        </div>

        <div v-if="mtoolStats" class="mtool-panel">
          <div class="mtool-head">
            <span class="mtool-name">{{ mtoolInfo?.fileName }}</span>
            <span class="mtool-tag">{{ mtoolInfo?.kind }}</span>
          </div>
          <div class="mtool-grid">
            <span>文件条数 <b>{{ mtoolStats.mtoolTotal }}</b></span>
            <span>游戏文本 <b>{{ mtoolStats.gameTotal }}</b></span>
            <span class="mtool-ok">命中 <b>{{ mtoolStats.matched }}</b></span>
            <span class="mtool-warn">乱码跳过 <b>{{ mtoolStats.garbledSkipped }}</b></span>
            <span>
              未命中
              <b>{{ Math.max(0, mtoolStats.gameTotal - mtoolStats.matched - mtoolStats.garbledSkipped) }}</b>
            </span>
          </div>
          <div class="mtool-grid mtool-sub">
            <span>精确 {{ mtoolStats.exact }}</span>
            <span>规范化 {{ mtoolStats.normalized }}</span>
            <span>多行拼接 {{ mtoolStats.composed }}</span>
            <span>去括号 {{ mtoolStats.loose }}</span>
            <span v-if="mtoolStats.garbledStripped">乱码剔除后使用 {{ mtoolStats.garbledStripped }}</span>
            <span v-if="mtoolInfo">文件内乱码条目 {{ mtoolInfo.garbledInFile }}</span>
          </div>
        </div>

        <div v-if="importStats.total" class="import-toolbar flex items-center gap-3">
          <input v-model="importSearch" class="tr-input flex-1" placeholder="搜索原文/译文..." />
        </div>

        <div v-if="importStats.total" class="import-table">
          <div class="import-row import-head">
            <span class="col-path">原文</span>
            <span class="col-val">译文（可编辑）</span>
          </div>
          <div
            v-for="e in filteredImportList.slice(0, 200)"
            :key="e.path"
            class="import-row"
          >
            <span class="col-path" :title="e.path">{{ e.path }}</span>
            <input
              :value="e.value"
              class="trans-input"
              placeholder="输入译文..."
              @input="importMap[e.path] = ($event.target as HTMLInputElement).value"
            />
          </div>
          <div v-if="filteredImportList.length > 200" class="preview-more">
            还有 {{ filteredImportList.length - 200 }} 条未显示，请缩小搜索范围
          </div>
        </div>
      </section>

      <!-- ─── 中间件区 ─── -->
      <section class="tr-section">
        <div class="section-head flex items-center justify-between">
          <div class="section-title">
            <span class="section-icon">⚙</span>
            <span>文本处理中间件</span>
            <span v-if="rules.length" class="section-count">{{ rules.length }} 条规则</span>
          </div>
          <div class="section-actions flex items-center gap-2">
            <button class="tb-btn" @click="addRule">
              <span class="btn-icon">+</span>
              <span>添加规则</span>
            </button>
            <button class="tb-btn" :disabled="!isConnected" @click="saveRules">
              <span class="btn-icon">💾</span>
              <span>保存到游戏</span>
            </button>
            <button class="tb-btn" :class="{ 'tb-btn-primary': showLogs }" :disabled="!isConnected" @click="toggleLogs">
              <span class="btn-icon">☰</span>
              <span>{{ showLogs ? '隐藏日志' : '查看日志' }}</span>
              <span v-if="captureLogs.length" class="log-badge">{{ captureLogs.length }}</span>
            </button>
          </div>
        </div>

        <div class="rule-list">
          <div v-if="!rules.length" class="rule-empty">暂无规则，点击「添加规则」创建</div>
          <div v-for="(r, i) in rules" :key="i" class="rule-item">
            <select v-model="r.type" class="rule-type-select">
              <option v-for="opt in ruleTypeOptions" :key="opt.value" :value="opt.value">{{ opt.label }}</option>
            </select>
            <template v-if="r.type === 'replace'">
              <input v-model="r.from" class="rule-input" placeholder="查找字符串" />
              <span class="rule-arrow">→</span>
              <input v-model="r.replacement" class="rule-input" placeholder="替换为" />
            </template>
            <template v-else-if="r.type === 'regex'">
              <input v-model="r.pattern" class="rule-input flex-1" placeholder="正则表达式" />
              <input v-model="r.flags" class="rule-input rule-flags" placeholder="标志" />
              <span class="rule-arrow">→</span>
              <input v-model="r.replacement" class="rule-input" placeholder="替换为" />
            </template>
            <template v-else>
              <span class="rule-hint">无需参数</span>
            </template>
            <button class="rule-del" @click="removeRule(i)">✕</button>
          </div>
        </div>

        <div class="middleware-test">
          <div class="test-label">测试文本</div>
          <textarea v-model="middlewareText" class="test-input" spellcheck="false" placeholder="输入要处理的文本..."></textarea>
          <div class="test-actions flex items-center gap-2">
            <button class="tb-btn tb-btn-primary" :disabled="!isConnected || !middlewareText || processing" @click="testProcess">
              <span class="btn-icon">▶</span>
              <span>{{ processing ? '处理中...' : '处理' }}</span>
            </button>
          </div>
          <div class="test-label">处理结果</div>
          <div class="test-output">
            {{ middlewareResult || '(处理后将显示在此)' }}
          </div>
        </div>

        <!-- 实时文本捕获日志 -->
        <div v-if="showLogs" class="capture-logs">
          <div class="logs-head flex items-center justify-between">
            <div class="logs-title-row flex items-center gap-3">
              <span class="logs-title">实时文本捕获</span>
              <label class="live-toggle" @click="toggleLiveReplace">
                <span class="live-toggle-track" :class="{ active: liveReplace }">
                  <span class="live-toggle-thumb"></span>
                </span>
                <span class="live-toggle-label">{{ liveReplace ? '实时替换 ON' : '实时替换 OFF' }}</span>
              </label>
            </div>
            <div class="logs-actions flex items-center gap-2">
              <button class="tb-btn" :disabled="loadingLogs" @click="loadLogs">
                <span class="btn-icon">↻</span>
                <span>{{ loadingLogs ? '加载中...' : '刷新' }}</span>
              </button>
              <button class="tb-btn" @click="clearLogs">
                <span class="btn-icon">✕</span>
                <span>清空</span>
              </button>
            </div>
          </div>
          <div v-if="!captureLogs.length" class="logs-empty">
            暂无捕获记录，在游戏中触发对话后这里会实时显示文本（每 2 秒自动刷新）
          </div>
          <div v-else class="logs-list">
            <div v-for="(log, i) in captureLogs" :key="i" class="log-entry" :class="{ 'log-error': log.error }">
              <div class="log-entry-head">
                <span class="log-time">{{ formatLogTime(log.time) }}</span>
                <span v-if="log.rulesCount" class="log-rules">{{ log.rulesCount }} 条规则</span>
                <span v-if="log.error" class="log-err-tag">错误</span>
              </div>
              <div class="log-entry-body">
                <div class="log-row">
                  <span class="log-label">原文</span>
                  <span class="log-text">{{ log.original || '(空)' }}</span>
                </div>
                <div v-if="log.processed" class="log-row">
                  <span class="log-label">处理后</span>
                  <span class="log-text log-text-result">{{ log.processed }}</span>
                </div>
                <div v-if="log.error" class="log-row">
                  <span class="log-label">错误</span>
                  <span class="log-text log-text-error">{{ log.error }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.translate-tab {
  background: var(--bg-color);
  color: var(--text-color);
  font-family: ui-sans-serif, system-ui, sans-serif;
}

.disconnected-banner {
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.4);
  color: #fca5a5;
  padding: 6px 12px;
  border-radius: 4px;
  font-size: 12px;
  margin: 8px 16px 0;
}

// ─── 顶部 ──────────────────────────────────────────────────────────────────
.tr-header {
  background: linear-gradient(180deg, var(--color-bg-deep) 0%, transparent 100%);
  flex-shrink: 0;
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

// ─── 主体 ──────────────────────────────────────────────────────────────────
.tr-body {
  padding: 12px 16px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.tr-section {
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
  font-size: 14px;
}

.section-count {
  font-size: 11px;
  font-weight: 400;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

.section-actions {
  gap: 8px;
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
  }
}

.tb-btn-warning {
  background: rgba(239, 68, 68, 0.12);
  border-color: rgba(239, 68, 68, 0.5);
  color: #fca5a5;

  &:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.22);
  }
}

.stored-banner {
  margin-top: 8px;
  padding: 6px 10px;
  background: rgba(34, 197, 94, 0.08);
  border: 1px solid rgba(34, 197, 94, 0.3);
  border-radius: 4px;
  font-size: 11px;
  color: #86efac;
}

// ─── MTool 互操作 ────────────────────────────────────────────────────────────

.priority-bar {
  display: flex;
  gap: 14px;
  padding: 4px 2px 0;
  font-size: 11px;
  color: var(--text-color-3);
}

.priority-item {
  font-variant-numeric: tabular-nums;
}

.mtool-panel {
  margin-top: 8px;
  padding: 8px 10px;
  background: rgba(147, 112, 219, 0.08);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  font-size: 11px;
  color: var(--text-color-2);
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.mtool-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--color-text-primary);
}

.mtool-name {
  font-weight: 600;
  word-break: break-all;
}

.mtool-tag {
  padding: 0 6px;
  border-radius: 8px;
  background: rgba(147, 112, 219, 0.2);
  color: var(--color-primary-light);
  font-size: 10px;
}

.mtool-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-variant-numeric: tabular-nums;

  b {
    color: var(--color-text-primary);
    font-weight: 600;
  }
}

.mtool-sub {
  color: var(--text-color-3);
  font-size: 10px;
}

.mtool-ok b {
  color: #86efac;
}

.mtool-warn b {
  color: #fbbf24;
}

.btn-icon {
  font-size: 11px;
  line-height: 1;
}

// ─── 表单元素 ──────────────────────────────────────────────────────────────
.tr-select,
.tr-input {
  height: 28px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 8px;
  outline: none;
  transition: border-color 0.18s ease;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.tr-input {
  font-family: ui-monospace, Consolas, monospace;
}

.tr-select {
  cursor: pointer;
  min-width: 100px;
}

// 导出格式是固定的，这里只做「说明是什么」，不做选择
.format-chip {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 10px;
  border: 1px solid var(--color-border-purple-2);
  background: rgba(147, 112, 219, 0.12);
  color: var(--text-color-3);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 10px;
  letter-spacing: 0.2px;
  user-select: none;
  white-space: nowrap;
}

// ─── 预览表 / 导入表（高度限制 40vh + 内部滚动） ───────────────────────────
.preview-table,
.import-table {
  margin-top: 8px;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  max-height: 40vh;
  overflow-y: auto;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(147, 112, 219, 0.3);
    border-radius: 3px;
  }
}

.preview-row,
.import-row {
  display: grid;
  grid-template-columns: 220px 1fr;
  gap: 8px;
  padding: 6px 10px;
  font-size: 12px;
  border-bottom: 1px solid rgba(147, 112, 219, 0.12);
  align-items: center;

  &:last-child {
    border-bottom: none;
  }
}

.preview-head,
.import-head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: rgba(147, 112, 219, 0.18);
  font-weight: 600;
  font-size: 11px;
  color: var(--text-color-2);
  backdrop-filter: blur(4px);
}

.col-path {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  color: var(--text-color-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.col-val {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-color);
  font-family: ui-monospace, Consolas, monospace;
}

.trans-input {
  height: 24px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 3px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 6px;
  outline: none;
  width: 100%;
  font-family: ui-monospace, Consolas, monospace;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.import-toolbar {
  margin-top: 8px;
}

.preview-more {
  position: sticky;
  bottom: 0;
  padding: 8px 10px;
  font-size: 11px;
  color: var(--text-color-3);
  text-align: center;
  background: rgba(147, 112, 219, 0.12);
  backdrop-filter: blur(4px);
}

// ─── 中间件规则 ────────────────────────────────────────────────────────────
.rule-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.rule-empty {
  color: var(--text-color-3);
  font-size: 12px;
  padding: 12px;
  text-align: center;
}

.rule-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  background: var(--color-bg-input);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
}

.rule-type-select {
  height: 28px;
  min-width: 80px;
  background: var(--color-bg-deep);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 6px;
  cursor: pointer;
  outline: none;
}

.rule-input {
  height: 28px;
  flex: 1;
  background: var(--color-bg-deep);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 0 8px;
  outline: none;
  font-family: ui-monospace, Consolas, monospace;
  min-width: 0;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.rule-flags {
  flex: 0 0 50px;
}

.rule-arrow {
  color: var(--text-color-3);
  font-size: 12px;
}

.rule-hint {
  color: var(--text-color-3);
  font-size: 11px;
  flex: 1;
}

.rule-del {
  width: 24px;
  height: 24px;
  background: transparent;
  border: 1px solid var(--color-border-purple-3);
  border-radius: 3px;
  color: #f87171;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.18s ease;
  flex-shrink: 0;

  &:hover {
    background: rgba(239, 68, 68, 0.15);
    border-color: rgba(239, 68, 68, 0.4);
  }
}

// ─── 中间件测试 ────────────────────────────────────────────────────────────
.middleware-test {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border-purple-2);
}

.test-label {
  font-size: 11px;
  color: var(--text-color-3);
  margin-bottom: 4px;
}

.test-input {
  width: 100%;
  min-height: 60px;
  background: var(--color-bg-deepest);
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  color: var(--color-text-primary);
  font-size: 12px;
  padding: 8px;
  outline: none;
  resize: vertical;
  font-family: ui-monospace, Consolas, monospace;

  &:focus {
    border-color: var(--color-border-pink-hover);
  }
}

.test-actions {
  margin: 8px 0;
}

.test-output {
  min-height: 60px;
  background: var(--color-bg-deepest);
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;
  color: var(--color-primary-light);
  font-size: 12px;
  padding: 8px;
  font-family: ui-monospace, Consolas, monospace;
  white-space: pre-wrap;
  word-break: break-all;
}

// ─── 导出错误提示 ──────────────────────────────────────────────────────────
.export-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  padding: 8px 12px;
  background: rgba(239, 68, 68, 0.1);
  border: 1px solid rgba(239, 68, 68, 0.35);
  border-radius: 4px;
  font-size: 12px;
  color: #fca5a5;
}

.err-icon {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: rgba(239, 68, 68, 0.3);
  border-radius: 50%;
  font-weight: 700;
  font-size: 10px;
  margin-top: 1px;
}

.err-text {
  flex: 1;
  word-break: break-all;
  font-family: ui-monospace, Consolas, monospace;
}

.err-close {
  flex-shrink: 0;
  background: transparent;
  border: none;
  color: #fca5a5;
  cursor: pointer;
  font-size: 12px;
  padding: 0 2px;

  &:hover {
    color: #fff;
  }
}

// ─── 日志徽标 ──────────────────────────────────────────────────────────────
.log-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  background: var(--color-primary);
  color: #fff;
  font-size: 10px;
  font-weight: 600;
  border-radius: 8px;
  margin-left: 2px;
}

// ─── 实时文本捕获日志 ──────────────────────────────────────────────────────
.capture-logs {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--color-border-purple-2);
}

.logs-head {
  margin-bottom: 8px;
}

.logs-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.logs-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--color-text-primary);
}

// 实时替换开关
.live-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  user-select: none;
}

.live-toggle-track {
  width: 32px;
  height: 18px;
  background: rgba(147, 112, 219, 0.25);
  border-radius: 9px;
  position: relative;
  transition: background 0.2s ease;

  &.active {
    background: var(--color-primary);
  }
}

.live-toggle-thumb {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 14px;
  height: 14px;
  background: #fff;
  border-radius: 50%;
  transition: transform 0.2s ease;

  .live-toggle-track.active & {
    transform: translateX(14px);
  }
}

.live-toggle-label {
  font-size: 11px;
  color: var(--text-color-3);

  .live-toggle-track.active ~ & {
    color: var(--color-primary-light);
  }
}

.logs-empty {
  padding: 16px;
  text-align: center;
  font-size: 12px;
  color: var(--text-color-3);
}

.logs-list {
  max-height: 40vh;
  overflow-y: auto;
  border: 1px solid var(--color-border-purple-2);
  border-radius: 4px;

  &::-webkit-scrollbar {
    width: 6px;
  }
  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(147, 112, 219, 0.3);
    border-radius: 3px;
  }
}

.log-entry {
  padding: 8px 12px;
  border-bottom: 1px solid rgba(147, 112, 219, 0.12);
  background: var(--color-bg-deepest);

  &:last-child {
    border-bottom: none;
  }

  &.log-error {
    background: rgba(239, 68, 68, 0.06);
  }
}

.log-entry-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}

.log-time {
  font-size: 11px;
  color: var(--text-color-3);
  font-family: ui-monospace, Consolas, monospace;
}

.log-rules {
  font-size: 10px;
  color: var(--text-color-3);
  background: rgba(147, 112, 219, 0.15);
  padding: 1px 6px;
  border-radius: 8px;
}

.log-err-tag {
  font-size: 10px;
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.2);
  padding: 1px 6px;
  border-radius: 8px;
}

.log-entry-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.log-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 11px;
}

.log-label {
  flex-shrink: 0;
  width: 40px;
  color: var(--text-color-3);
}

.log-text {
  flex: 1;
  color: var(--text-color);
  word-break: break-all;
  font-family: ui-monospace, Consolas, monospace;
}

.log-text-result {
  color: var(--color-primary-light);
}

.log-text-error {
  color: #fca5a5;
}
</style>
