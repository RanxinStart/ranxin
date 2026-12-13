// 引擎能力上下文（单例）
//
// 解决的问题：同一个界面要服务不同引擎，但能力不一样。
// 这里统一回答两个问题：
//   1. 这个游戏由谁负责？（哪个插件认领了它，能力走进程还是运行时通道）
//   2. 它能做什么？（provides → 能力 id 集合）
//
// 目录的优先级：**实时连接 > 引擎页手动选择 > 最近启动的游戏**。
// 连上了就一定走运行时通道，不需要猜；没连上才回落到目录探测。
import { computed, ref } from 'vue'
import {
  listEnginePlugins,
  resolveEngine,
  getLiveGameDir,
  type EngineFeature,
  type EnginePluginInfo,
  type EngineResolution,
} from '@/rust/enginePlugin'
import { readLaunchedGame } from '@/utils/lastLaunch'
import { useCirnoData } from './useCirnoData'

// ─── 模块级单例状态 ──────────────────────────────────────────────────────────
const gameDir = ref('')
const provider = ref<EnginePluginInfo | null>(null)
const resolution = ref<EngineResolution | null>(null)
const features = ref<EngineFeature[]>([])
const loading = ref(false)
/** 是否完成过至少一次解析（UI 用它在解析完成前不做禁用，避免闪烁） */
const resolvedOnce = ref(false)
const error = ref('')

const provides = computed(() => new Set(provider.value?.provides ?? []))
const engineLabel = computed(() => resolution.value?.displayName || '')
/** 能力是否由游戏内运行时通道执行（当前只有 MV/MZ 的 cirno-js） */
const isLiveChannel = computed(() => provider.value?.channel === 'live')
const hasProvider = computed(() => !!provider.value)

function has(feature: string): boolean {
  return provides.value.has(feature)
}

/** 任意一项能力满足即可（多实现来源的场景，如 translate.live / translate.file） */
function hasAny(list: string[]): boolean {
  return list.some((f) => provides.value.has(f))
}

function featureLabel(id: string): string {
  return features.value.find((f) => f.id === id)?.label || id
}

/** 给禁用态用的说明：「当前引擎（RPG Maker VX Ace）不支持「地图」」 */
function reasonFor(labelOrId: string): string {
  const label = featureLabel(labelOrId)
  const who = engineLabel.value ? `当前引擎（${engineLabel.value}）` : '当前引擎'
  return `${who}不支持「${label}」`
}

// ─── 能力目录（宿主提供，只拉一次） ──────────────────────────────────────────
async function loadCatalog() {
  if (features.value.length) return
  try {
    const res = await listEnginePlugins()
    features.value = res.features || []
  } catch {
    // 目录拿不到不影响解析，UI 会用 id 兜底显示
  }
}

// ─── 解析 ────────────────────────────────────────────────────────────────────
let inFlight: Promise<void> | null = null

/**
 * 重新解析当前游戏的提供者与能力。
 *
 * @param dir 显式指定目录（引擎页选择/切换游戏时传）；不传则按优先级自动取
 */
async function refresh(dir?: string): Promise<void> {
  // 已有解析在跑时先等它结束：显式传 dir 的调用不能被"先到先得"吞掉
  if (inFlight) await inFlight

  inFlight = (async () => {
    loading.value = true
    try {
      await loadCatalog()

      // 只在真的连上时才问游戏要路径：没连上时这个命令会走 HTTP 超时，
      // 白白拖慢解析，还会让页签在"该灰"之前多亮几秒
      const live =
        useCirnoData().connectionStatus.value === 'connected' ? await getLiveGameDir() : null
      const target = dir || live || gameDir.value || readLaunchedGame()?.dir || ''

      if (!target) {
        gameDir.value = ''
        provider.value = null
        resolution.value = null
        error.value = ''
        return
      }

      gameDir.value = target
      const res = await resolveEngine(target)
      resolution.value = res
      provider.value = res.provider ?? null
      if (!res.matched) {
        error.value = res.reason || '没有插件认得这个目录'
      } else {
        error.value = ''
      }
    } catch (e) {
      error.value = typeof e === 'string' ? e : String(e)
      provider.value = null
      resolution.value = null
    } finally {
      loading.value = false
      resolvedOnce.value = true
      inFlight = null
    }
  })()

  return inFlight
}

/** 引擎页手动指定目录：写入上下文并立刻重新解析 */
async function setGameDir(dir: string): Promise<void> {
  gameDir.value = dir
  await refresh(dir)
}

export function useEngineContext() {
  return {
    // 状态
    gameDir,
    provider,
    resolution,
    features,
    loading,
    resolvedOnce,
    error,
    provides,
    engineLabel,
    isLiveChannel,
    hasProvider,
    // 查询
    has,
    hasAny,
    featureLabel,
    reasonFor,
    // 动作
    refresh,
    setGameDir,
  }
}
