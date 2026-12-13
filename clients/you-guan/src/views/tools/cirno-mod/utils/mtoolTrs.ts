// MTool 翻译文件 ↔ YouGuan 互操作适配层
// ---------------------------------------------------------------------
// 依据 docs/standards/mtool-trs-interop.md（格式规范 + 破解记录）。
//
// 设计要点：
//   1. key 契约 = 与游戏内字符串逐字节相等。所有 key 生成/查表都走
//      cirno-trs-core.js 的 normalizeKey（与注入脚本同一份实现）。
//   2. 绝不把乱码译文写回游戏：detectGarbled 命中即跳过。
//   3. TrsData.bin / TrsData.json（编码格式）目前无法解码，解析时显式抛错，
//      不猜、不静默降级。
//
// 导入时需要的数据流（不要在前端对超大对象做同步 JSON.stringify）：
//   文件 → parseMtool* → resolveEntries(gameKeys, entries) → {应用表, 统计}

import '@/views/games/class/cirno-trs-core.js'

// ─── 共享 key 规范（cirno-trs-core.js 的 TS 视图） ───────────────────────────
interface TrsCoreApi {
  normalizeKey(s: unknown): string
  isPrunableKey(s: string): boolean
  toKey(s: unknown): string
  detectGarbled(s: unknown, threshold?: number): { ratio: number; garbled: boolean; count: number }
  isGarbleCode(c: number): boolean
  mergeLines(lines: string[]): string
  splitToLines(text: string, n: number): string[]
  classifySource(src: string): 'P0' | 'P1' | 'P2'
  MERGE_CODES: Record<number, boolean>
  GARBLE_DEFAULT_THRESHOLD: number
  version: string
}

const CORE = (globalThis as unknown as { CirnoTrsCore?: TrsCoreApi }).CirnoTrsCore

if (!CORE) {
  // 说明：core 通过副作用 import 注入到 globalThis，正常不会走到这里
  console.error('[mtoolTrs] cirno-trs-core.js 未加载，key 规范缺失')
}

// ─── 常量 ────────────────────────────────────────────────────────────────────
/** MTool 编码容器（TrsData.bin / TrsData.json）的 4 字节魔数 */
export const MTOOL_BIN_MAGIC = [0x99, 0x99, 0x99, 0x98]
/** 编码容器头部长度（魔数 4 + 版本 1 + 32 字节零区 + 1 字节标记） */
export const MTOOL_BIN_HEADER_LEN = 38

// ─── 类型 ────────────────────────────────────────────────────────────────────
export interface MtoolTrsMeta {
  hackVer: number
  gameTitle: string
  gameTitleTrs: string
  versionId: number
  locale: string
  engine: string
  from: number
  to: number
  oriFileName: string
  strLength: number
  cacheHitLength: number
}

export interface MtoolTrsFile {
  /** 元数据（缺失字段用默认值） */
  meta: MtoolTrsMeta
  /** 原文 → 译文（未翻译时为空串） */
  entries: Record<string, string>
  /** 原始 data 字符串（二次序列化的原文，便于原样写回） */
  rawData?: string
}

export type MtoolFileKind =
  | 'trsNdata' // 明文 trsNdata.json（名字/术语表）
  | 'trsDataJson' // 编码 TrsData.json（老版本正文）
  | 'trsDataBin' // 编码 TrsData.bin（正文）
  | 'manualTransFile' // 明文 ManualTransFile.json（MTool 手工翻译导出）
  | 'plainMap' // 明文 {原文:译文}
  | 'unknown'

export interface GarbledResult {
  ratio: number
  garbled: boolean
}

export interface MtoolResolveStats {
  /** MTool 条目总数 */
  mtoolTotal: number
  /** 游戏侧 key 总数 */
  gameTotal: number
  /** 逐字节精确命中 */
  exact: number
  /** 规范化（首尾空白/换行）后命中 */
  normalized: number
  /** 多行段由各行译文拼接命中 */
  composed: number
  /** 去掉首尾括号后命中（P1 松散匹配） */
  loose: number
  /** 命中但译文含乱码，已跳过 */
  garbledSkipped: number
  /** 命中且译文含乱码，已剔除乱码字符后使用 */
  garbledStripped: number
  /** 最终可写入游戏的条数 */
  matched: number
  /** 未命中样例（最多 20 条） */
  missingSamples: string[]
}

export interface MtoolMergeConflict {
  key: string
  a: string
  b: string
}

// ─── 错误 ────────────────────────────────────────────────────────────────────
export class MtoolTrsParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MtoolTrsParseError'
  }
}

/** 编码容器（TrsData.bin / TrsData.json）暂不支持 */
export class MtoolTrsUnsupportedError extends Error {
  code: string
  constructor(message: string, code = 'ENCRYPTED_CONTAINER') {
    super(message)
    this.name = 'MtoolTrsUnsupportedError'
    this.code = code
  }
}

// ─── 共享规范转发（单实现） ──────────────────────────────────────────────────
/** 与注入脚本完全一致的 key 规范化 */
export function normalizeKey(s: string): string {
  return CORE ? CORE.normalizeKey(s) : String(s ?? '').trim()
}

/** 剪枝判定（纯数字 / 32 位 hash / 38+ hex / sprintf / 纯符号） */
export function isPrunableKey(s: string): boolean {
  return CORE ? CORE.isPrunableKey(s) : !s
}

/** 乱码检出（CJK 扩展A + 私用区占比） */
export function detectGarbled(s: string, threshold?: number): GarbledResult {
  if (!CORE) return { ratio: 0, garbled: false }
  const r = CORE.detectGarbled(s, threshold)
  return { ratio: r.ratio, garbled: r.garbled }
}

// ─── 文件识别 ────────────────────────────────────────────────────────────────
export function isMtoolBinContainer(buf: Uint8Array): boolean {
  if (buf.length < 4) return false
  return MTOOL_BIN_MAGIC.every((b, i) => buf[i] === b)
}

export function detectMtoolFileKind(buf: Uint8Array, fileName = ''): MtoolFileKind {
  const name = fileName.toLowerCase()
  if (isMtoolBinContainer(buf)) {
    return name.endsWith('.bin') ? 'trsDataBin' : 'trsDataJson'
  }
  // 明文 JSON
  const head = decodeUtf8(buf.subarray(0, Math.min(buf.length, 4096))).replace(/^\uFEFF/, '')
  const trimmed = head.trimStart()
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[') && !trimmed.startsWith('"')) {
    return 'unknown'
  }
  if (name.includes('manualtransfile')) return 'manualTransFile'
  if (name.includes('trsndata')) return 'trsNdata'
  // 含 "data" 字段但整体是明文 → 也是 trsNdata 结构
  if (trimmed.startsWith('{') && /"hackVer"\s*:/.test(head)) return 'trsNdata'
  return 'plainMap'
}

// ─── 解析：明文 ──────────────────────────────────────────────────────────────
const DEFAULT_META: MtoolTrsMeta = {
  hackVer: 60,
  gameTitle: '',
  gameTitleTrs: 'NoName',
  versionId: 0,
  locale: 'ja_JP',
  engine: 'Baidu',
  from: 0,
  to: 1,
  oriFileName: '',
  strLength: 0,
  cacheHitLength: 0,
}

/**
 * 解析明文格式（trsNdata.json / TrsData.json 明文变体 / ManualTransFile.json）。
 * 自动处理三种形态：
 *   1. { hackVer, …, data: "<二次序列化 JSON 字符串>" }  ← MTool 原生落盘格式
 *   2. { ori: [...], dst: [...] }                        ← MTool 内存结构
 *   3. { "原文": "译文", ... }                            ← 手工翻译文件 / 旧格式
 */
export function parseMtoolTrs(text: string): MtoolTrsFile {
  const raw = stripBom(text).trim()
  if (!raw) throw new MtoolTrsParseError('文件为空')
  let outer: unknown
  try {
    outer = JSON.parse(raw)
  } catch (e) {
    throw new MtoolTrsParseError(`不是合法 JSON：${errMsg(e)}`)
  }
  return fromParsed(outer)
}

function fromParsed(outer: unknown): MtoolTrsFile {
  // 直接拿到 data 字符串
  if (typeof outer === 'string') {
    return { meta: { ...DEFAULT_META }, entries: parseDataString(outer) }
  }
  if (Array.isArray(outer)) {
    // [{original, translated}] 之类的旧数组格式
    const entries: Record<string, string> = {}
    for (const it of outer) {
      if (it && typeof it === 'object') {
        const o = it as Record<string, unknown>
        const k = (o.original ?? o.ori ?? o.key) as string | undefined
        const v = (o.translated ?? o.dst ?? o.value) as string | undefined
        if (typeof k === 'string' && k) entries[k] = typeof v === 'string' ? v : ''
      }
    }
    return { meta: { ...DEFAULT_META }, entries }
  }
  if (!isPlainObject(outer)) throw new MtoolTrsParseError('无法识别的结构（既不是对象也不是数组）')

  const o = outer as Record<string, unknown>

  // 形态 1：MTool 原生容器（data 为二次序列化字符串）
  //
  // ⚠️ 不能只判 typeof o.data === 'string'：ManualTransFile.json 是扁平 map，
  // 里面可能恰好存在原文为 "data" 的条目（实测 19893 条里就有一个），
  // 其值是普通译文文本，会被误当成容器而抛「data 字段不是合法 JSON」，整文件导入失败。
  // 因此要求「有元数据字段」或「data 的内容确实是 JSON 对象/数组」才算容器。
  const dataLooksLikeContainer =
    typeof o.data === 'string' && /^[\s]*[{[]/.test(o.data as string)
  const hasMetaField = 'hackVer' in o || 'gameTitle' in o || 'oriFileName' in o
  if (typeof o.data === 'string' && (hasMetaField || dataLooksLikeContainer)) {
    const entries = parseDataString(o.data)
    return { meta: pickMeta(o), entries, rawData: o.data }
  }
  // 形态 2：平行数组
  if (Array.isArray(o.ori) && Array.isArray(o.dst)) {
    const ori = o.ori as unknown[]
    const dst = o.dst as unknown[]
    const entries: Record<string, string> = {}
    for (let i = 0; i < ori.length; i++) {
      const k = ori[i]
      if (typeof k !== 'string' || !k) continue
      entries[k] = typeof dst[i] === 'string' ? (dst[i] as string) : ''
    }
    return { meta: pickMeta(o), entries }
  }
  // 形态 3：扁平 map
  return { meta: { ...DEFAULT_META }, entries: asEntryMap(o) }
}

/** data 字段：先 JSON.parse 再转成 map（兼容内部又是 {ori,dst} 的情况） */
function parseDataString(dataStr: string): Record<string, string> {
  const s = dataStr.trim()
  if (!s) return {}
  let inner: unknown
  try {
    inner = JSON.parse(s)
  } catch (e) {
    throw new MtoolTrsParseError(`data 字段不是合法 JSON：${errMsg(e)}`)
  }
  if (isPlainObject(inner)) {
    const o = inner as Record<string, unknown>
    if (Array.isArray(o.ori) && Array.isArray(o.dst)) {
      const ori = o.ori as unknown[]
      const dst = o.dst as unknown[]
      const entries: Record<string, string> = {}
      for (let i = 0; i < ori.length; i++) {
        const k = ori[i]
        if (typeof k === 'string' && k) entries[k] = typeof dst[i] === 'string' ? (dst[i] as string) : ''
      }
      return entries
    }
    return asEntryMap(o)
  }
  throw new MtoolTrsParseError('data 字段解析后不是对象')
}

function asEntryMap(o: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of Object.keys(o)) {
    const v = o[k]
    if (typeof v === 'string') out[k] = v
    else if (typeof v === 'number') out[k] = String(v)
  }
  return out
}

function pickMeta(o: Record<string, unknown>): MtoolTrsMeta {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
  const str = (v: unknown, d: string) => (typeof v === 'string' ? v : d)
  return {
    hackVer: num(o.hackVer, DEFAULT_META.hackVer),
    gameTitle: str(o.gameTitle, DEFAULT_META.gameTitle),
    gameTitleTrs: str(o.gameTitleTrs, DEFAULT_META.gameTitleTrs),
    versionId: num(o.versionId, DEFAULT_META.versionId),
    locale: str(o.locale, DEFAULT_META.locale),
    engine: str(o.engine, DEFAULT_META.engine),
    from: num(o.from, DEFAULT_META.from),
    to: num(o.to, DEFAULT_META.to),
    oriFileName: str(o.oriFileName, DEFAULT_META.oriFileName),
    strLength: num(o.strLength, DEFAULT_META.strLength),
    cacheHitLength: num(o.cacheHitLength, DEFAULT_META.cacheHitLength),
  }
}

// ─── 解析：编码容器 ──────────────────────────────────────────────────────────
/**
 * 解析 MTool 编码容器（TrsData.bin / TrsData.json）。
 *
 * 现状（详见规范文档 §5）：头部 `99 99 99 98 | 04 | 30×32 | 05 | {`，正文为
 * **固定 keystream 的流加密**——两个不同游戏、不同年份的文件在相同偏移处
 * keystream 完全一致；且 38 字节之后的密文字节分布接近均匀（255 个符号各
 * ~5840 次），XOR / 单字节映射 / 单表替换 / zlib 直读 / 常见 RC4 短密钥 /
 * 常见 PRNG 种子全部尝试失败。没有算法或密钥就无法还原。
 *
 * 因此本函数只做两件确定的事：
 *   1) 明文 JSON（少数版本直接以 JSON 落盘）→ 正常解析；
 *   2) 编码容器 → 抛 MtoolTrsUnsupportedError，绝不返回半成品。
 */
export function parseMtoolTrsBin(buf: ArrayBuffer | Uint8Array): MtoolTrsFile {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  if (!bytes.length) throw new MtoolTrsParseError('文件为空')

  // 1) 明文 JSON（BOM 或 '{' 开头）
  if (bytes[0] === 0x7b || (bytes[0] === 0xef && bytes[1] === 0xbb)) {
    return parseMtoolTrs(decodeUtf8(bytes))
  }

  // 2) 编码容器
  if (isMtoolBinContainer(bytes)) {
    const header = bytes.subarray(0, MTOOL_BIN_HEADER_LEN)
    const decoded = tryDecodeAt3000(bytes)
    if (decoded) return parseMtoolTrs(decoded)
    throw new MtoolTrsUnsupportedError(
      `MTool 编码容器（TrsData.bin / TrsData.json）暂不支持：正文为固定 keystream 流加密，` +
        `需 MTool 的解码算法或密钥才能还原。头部 ${hex(header.subarray(0, 8))}…（共 ${bytes.length} 字节）已确认为加密容器，` +
        `请改用 trsNdata.json 或 ManualTransFile.json 导入。`,
    )
  }

  throw new MtoolTrsUnsupportedError(
    `无法识别的二进制格式（首 8 字节 ${hex(bytes.subarray(0, 8))}）`,
    'UNKNOWN_BINARY',
  )
}

/**
 * 尝试「跳过 38 字节头，把每个 UTF-16LE 字符还原为 char-0x3000 的低字节」的读法。
 * 该映射只在头部（ASCII '0' 区）成立，正文段不成立——保留实现是为了给出可读的
 * 失败证据，而不是为了「碰运气解出来」。
 */
function tryDecodeAt3000(bytes: Uint8Array): string | null {
  const out: number[] = []
  for (let i = MTOOL_BIN_HEADER_LEN; i + 1 < bytes.length; i += 2) {
    if (bytes[i + 1] !== 0x30) return null // 高字节不是 0x30 → 假设不成立
    out.push(bytes[i])
  }
  if (!out.length) return null
  const text = decodeUtf8(new Uint8Array(out))
  if (!text.trimStart().startsWith('{')) return null
  return text
}

// ─── 序列化 ──────────────────────────────────────────────────────────────────
/**
 * 生成 MTool 兼容文件（trsNdata.json 形态）。
 * 外两层都按 JSON.stringify(x, null, 4) —— 与实测原件完全一致（缩进 4 空格、
 * data 字段为二次序列化的字符串）。
 */
export function toMtoolTrs(entries: Record<string, string>, meta: Partial<MtoolTrsMeta> = {}): string {
  const m: MtoolTrsMeta = { ...DEFAULT_META, ...meta }
  const data = JSON.stringify(entries, null, 4)
  const payload = {
    hackVer: m.hackVer,
    gameTitle: m.gameTitle,
    gameTitleTrs: m.gameTitleTrs,
    versionId: m.versionId,
    locale: m.locale,
    engine: m.engine,
    from: m.from,
    to: m.to,
    oriFileName: m.oriFileName,
    strLength: m.strLength,
    cacheHitLength: m.cacheHitLength,
    data,
  }
  return JSON.stringify(payload, null, 4)
}

/** 生成 ManualTransFile.json（MTool 手工翻译导出格式：{原文:译文}） */
export function toManualTransFile(entries: Record<string, string>): string {
  return JSON.stringify(entries, null, 4)
}

// ─── 合并 ────────────────────────────────────────────────────────────────────
export interface MtoolMergeResult {
  merged: MtoolTrsFile
  conflicts: MtoolMergeConflict[]
}

export type MergeConflictPolicy = 'keep-a' | 'prefer-b' | 'prefer-nonempty-a' | 'prefer-nonempty-b'

/**
 * 合并两份翻译。
 * 默认策略 prefer-nonempty-b：a 为空则保留 b；两者都非空且不同 → 记为冲突并保留 a。
 */
export function mergeTrs(
  a: MtoolTrsFile | Record<string, string>,
  b: MtoolTrsFile | Record<string, string>,
  policy: MergeConflictPolicy = 'prefer-nonempty-b',
): MtoolMergeResult {
  const ea = toEntries(a)
  const eb = toEntries(b)
  const merged: Record<string, string> = { ...ea }
  const conflicts: MtoolMergeConflict[] = []

  for (const k of Object.keys(eb)) {
    if (!(k in merged)) {
      merged[k] = eb[k]
      continue
    }
    const va = merged[k]
    const vb = eb[k]
    if (va === vb) continue
    if (!va) {
      merged[k] = vb
      continue
    }
    if (!vb) continue
    conflicts.push({ key: k, a: va, b: vb })
    if (policy === 'prefer-b' || policy === 'prefer-nonempty-b') merged[k] = vb
    // keep-a / prefer-nonempty-a → 保持 a
  }

  const ma = isTrsFile(a) ? a.meta : { ...DEFAULT_META }
  return { merged: { meta: { ...ma }, entries: merged }, conflicts }
}

// ─── 命中解析（互操作的核心） ────────────────────────────────────────────────
export interface ResolveOptions {
  /** 乱码阈值，默认 0.02（实测 0% 与 ≥5% 之间有干净空隙） */
  garbleThreshold?: number
  /** 未命中样例上限，默认 20 */
  sampleLimit?: number
  /** 是否启用「去掉首尾括号」的松散匹配，默认 true */
  looseBracket?: boolean
  /**
   * 乱码译文处理策略（默认 skip = 整条丢弃，绝不写回游戏）
   *  - skip：丢弃（默认，安全）
   *  - strip：剔除乱码字符后使用（需用户显式开启，会丢字但可读）
   */
  garbledPolicy?: 'skip' | 'strip'
}

/**
 * 把 MTool 条目映射到游戏侧 key 上。
 *
 * 关键：游戏侧 key 来自 /translate/export（已按同一套 normalizeKey 生成），
 * MTool 侧 key 保留原样。四级命中阶梯：
 *   1. 精确
 *   2. 规范化（首尾空白 / CRLF）
 *   3. 多行段：游戏 key 用 '\n' 拆开后逐行都能命中 → 拼接各行译文
 *   4. 去首尾括号（（…）「…」『…』【…】(…)）
 * 命中但译文乱码 → 计入 garbledSkipped 并丢弃（绝不写回）。
 */
export function resolveEntries(
  gameKeys: string[],
  mtoolEntries: Record<string, string>,
  opts: ResolveOptions = {},
): { result: Record<string, string>; stats: MtoolResolveStats } {
  const threshold = opts.garbleThreshold
  const sampleLimit = opts.sampleLimit ?? 20
  const useLoose = opts.looseBracket !== false
  const garbledPolicy: 'skip' | 'strip' = opts.garbledPolicy === 'strip' ? 'strip' : 'skip'

  // 规范化索引（MTool 侧 key 可能带首尾空白）
  const normIndex = new Map<string, string>()
  for (const k of Object.keys(mtoolEntries)) {
    const nk = normalizeKey(k)
    if (!nk) continue
    if (!normIndex.has(nk)) normIndex.set(nk, k)
  }

  const result: Record<string, string> = {}
  const stats: MtoolResolveStats = {
    mtoolTotal: Object.keys(mtoolEntries).length,
    gameTotal: gameKeys.length,
    exact: 0,
    normalized: 0,
    composed: 0,
    loose: 0,
    garbledSkipped: 0,
    garbledStripped: 0,
    matched: 0,
    missingSamples: [],
  }

  for (const key of gameKeys) {
    const nk = normalizeKey(key)
    let dst = ''
    let via: 'exact' | 'normalized' | 'composed' | 'loose' | '' = ''

    // 1) 精确
    if (typeof mtoolEntries[key] === 'string' && mtoolEntries[key] !== '') {
      dst = mtoolEntries[key]
      via = 'exact'
    }
    // 2) 规范化
    if (!dst) {
      const src = normIndex.get(nk)
      if (src !== undefined && mtoolEntries[src]) {
        dst = mtoolEntries[src]
        via = nk === key ? 'exact' : 'normalized'
      }
    }
    // 3) 多行段拼接
    if (!dst && nk.indexOf('\n') >= 0) {
      const lines = nk.split('\n')
      const parts: string[] = []
      let ok = true
      for (const ln of lines) {
        const src = normIndex.get(normalizeKey(ln))
        const v = src !== undefined ? mtoolEntries[src] : undefined
        if (typeof v !== 'string' || v === '') {
          ok = false
          break
        }
        parts.push(v)
      }
      if (ok) {
        dst = parts.join('\n')
        via = 'composed'
      }
    }
    // 4) 去首尾括号
    if (!dst && useLoose) {
      const stripped = stripOuterBrackets(nk)
      if (stripped && stripped !== nk) {
        const src = normIndex.get(stripped)
        const v = src !== undefined ? mtoolEntries[src] : undefined
        if (typeof v === 'string' && v !== '') {
          dst = v
          via = 'loose'
        }
      }
    }

    if (!dst) {
      if (stats.missingSamples.length < sampleLimit) stats.missingSamples.push(key)
      continue
    }

    // 乱码拦截：默认整条丢弃，绝不写回
    const g = detectGarbled(dst, threshold)
    if (g.garbled) {
      if (garbledPolicy === 'strip') {
        const repaired = stripGarbledChars(dst)
        if (repaired && !detectGarbled(repaired, threshold).garbled) {
          dst = repaired
          stats.garbledStripped++
        } else {
          stats.garbledSkipped++
          continue
        }
      } else {
        stats.garbledSkipped++
        continue
      }
    }

    result[key] = dst
    stats.matched++
    if (via === 'exact') stats.exact++
    else if (via === 'normalized') stats.normalized++
    else if (via === 'composed') stats.composed++
    else if (via === 'loose') stats.loose++
  }

  return { result, stats }
}

/** 剔除 CJK 扩展A / 私用区字符（用于「乱码修复」实验模式） */
export function stripGarbledChars(s: string): string {
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0) || 0
    if (!CORE || !CORE.isGarbleCode(c)) out += ch
  }
  return out
}

/** 去掉首尾成对括号（仅在「配对括号」时剥离，避免误伤） */
const BRACKET_PAIRS: Array<[string, string]> = [
  ['（', '）'],
  ['(', ')'],
  ['「', '」'],
  ['『', '』'],
  ['【', '】'],
  ['［', '］'],
  ['[', ']'],
]

export function stripOuterBrackets(s: string): string {
  for (const [l, r] of BRACKET_PAIRS) {
    if (s.length > 2 && s.startsWith(l) && s.endsWith(r)) {
      return s.slice(l.length, s.length - r.length).trim()
    }
  }
  return s
}

// ─── 工具 ────────────────────────────────────────────────────────────────────
function toEntries(x: MtoolTrsFile | Record<string, string>): Record<string, string> {
  return isTrsFile(x) ? x.entries : x
}

function isTrsFile(x: unknown): x is MtoolTrsFile {
  return !!x && typeof x === 'object' && 'entries' in (x as Record<string, unknown>)
}

function isPlainObject(x: unknown): boolean {
  return !!x && typeof x === 'object' && !Array.isArray(x)
}

function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s
}

function decodeUtf8(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  } catch {
    let s = ''
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i])
    return s
  }
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ')
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
