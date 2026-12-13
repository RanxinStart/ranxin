<script setup lang="ts">
// Maps Tab - 可视化地图查看器
// 三栏布局：左侧地图列表 / 中间 Canvas 网格画布 / 右侧地图详情
// 玩家位置每 2 秒轮询一次，红点带脉冲动画与位置过渡动画
// 左键拖动平移画布 / 右键弹出操作菜单（瞬移/复制坐标）
import { invoke } from '@tauri-apps/api/core'
import { useMessage, NDropdown } from 'naive-ui'
import { useCirnoData } from '../../composables/useCirnoData'
import type { MapInfo, MapGrid, PlayerInfo, BlockedCell } from '../../types'

const { pushLog } = useCirnoData()
const message = useMessage()

// ─── 常量 ────────────────────────────────────────────────────────────────────
const CELL_SIZE = 24                  // 基准单元格像素大小（fitScale=1, viewScale=1 时）
const PLAYER_REFRESH_INTERVAL = 2000  // 玩家位置刷新间隔（毫秒）
const PLAYER_TRANSITION_MS = 400      // 玩家位置过渡动画时长（毫秒）
const TELEPORT_SETTLE_MS = 200        // 瞬移后等待游戏处理的延迟
const MIN_SCALE = 1                   // 最小缩放（100% = 刚好适应窗口）
const MAX_SCALE = 8                   // 最大缩放（800% = 适应窗口后再放大 8 倍）
const SCALE_STEP = 0.25               // 滚轮每次步长
const WRAPPER_PADDING = 24            // canvas-wrapper 两侧 padding 之和（12 * 2）

// ─── 响应式状态 ──────────────────────────────────────────────────────────────
const maps = ref<MapInfo[]>([])
const selectedMapId = ref<number | null>(null)
const mapGrid = ref<MapGrid | null>(null)
const mapGridError = ref<string>('')
const playerInfo = ref<PlayerInfo | null>(null)
const searchKeyword = ref('')
const loadingMaps = ref(false)
const loadingGrid = ref(false)
const teleporting = ref(false)

// 不可通行格子（建筑/隔挡）
const blockedCells = ref<BlockedCell[]>([])

// 视图缩放：viewScale=1 表示"100% 适应窗口"（地图刚好填满/放入 wrapper）
// 实际像素大小 = CELL_SIZE * baseFitScale * viewScale
// baseFitScale 由 wrapper 尺寸与地图尺寸动态计算，监听窗口 resize 自动更新
const viewScale = ref(1)
const baseFitScale = ref(1)
const cellSize = computed(() => CELL_SIZE * baseFitScale.value * viewScale.value)

// Canvas hover 状态
const hoverCoord = ref<{ x: number; y: number } | null>(null)
const hoveredEvent = ref<MapGrid['events'][number] | null>(null)
const tooltipPos = ref({ x: 0, y: 0 })

// 手动瞬移输入
const manualMapId = ref<number | null>(null)
const manualX = ref<number | null>(null)
const manualY = ref<number | null>(null)

// 确认对话框
const confirmVisible = ref(false)
const confirmTarget = ref<{ mapId: number; mapName: string; x: number; y: number } | null>(null)

// 拖动平移状态
const isDragging = ref(false)
let dragStartX = 0
let dragStartY = 0
let dragStartScrollX = 0
let dragStartScrollY = 0

// 右键菜单状态
const contextMenuVisible = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)
const contextMenuTarget = ref<{ mapId: number; mapName: string; x: number; y: number } | null>(null)
// 右键菜单选项：当点击格子上有事件时动态追加"启动事件"
const contextMenuOptions = computed(() => {
  const opts: Array<{ label: string; key: string }> = [
    { label: '瞬移到此处', key: 'teleport' },
  ]
  const t = contextMenuTarget.value
  if (t && mapGrid.value?.events?.some((e) => e.x === t.x && e.y === t.y)) {
    opts.push({ label: '启动事件', key: 'startEvent' })
  }
  opts.push({ label: '复制坐标', key: 'copy' })
  opts.push({ label: '取消', key: 'cancel' })
  return opts
})

// 定位到玩家位置标志
let pendingScrollToPlayer = false

// ─── Canvas 引用 ─────────────────────────────────────────────────────────────
const baseCanvasRef = ref<HTMLCanvasElement | null>(null)
const playerCanvasRef = ref<HTMLCanvasElement | null>(null)
const canvasWrapperRef = ref<HTMLDivElement | null>(null)

// 玩家位置渲染坐标（连续值，用于过渡动画）
const playerDisplayPos = ref<{ x: number; y: number } | null>(null)
let playerPrevPos = { x: 0, y: 0 }
let playerTargetPos = { x: 0, y: 0 }
let playerTransitionStart = 0
let playerAnimRafId: number | null = null

// ─── 计算属性 ────────────────────────────────────────────────────────────────
const filteredMaps = computed<MapInfo[]>(() => {
  const kw = searchKeyword.value.trim().toLowerCase()
  // 如果玩家所在地图不在 maps.value 中（如标题画面、特殊事件地图），
  // 在列表顶部插入一个 fallback 项，让用户能看到并选中玩家当前地图
  // 注意：仅当 mapId 是有效正整数时才插入（避免 -1 / undefined / null 触发误插入）
  let list = maps.value
  const playerMapId = playerInfo.value?.mapId
  if (typeof playerMapId === 'number' && playerMapId >= 0) {
    if (!maps.value.some((m) => m.id === playerMapId)) {
      const fallback: MapInfo = {
        id: playerMapId,
        name: `Map ${playerMapId}（玩家当前）`,
      }
      list = [fallback, ...maps.value]
    }
  }
  if (!kw) return list
  return list.filter(
    (m) => m.name.toLowerCase().includes(kw) || String(m.id).includes(kw),
  )
})

const selectedMap = computed<MapInfo | null>(() => {
  if (selectedMapId.value == null) return null
  const found = maps.value.find((m) => m.id === selectedMapId.value)
  if (found) return found
  // Fallback: 玩家可能在 MapInfos 中未注册的地图（如标题画面 mapId=0、特殊事件地图），
  // 但 mapGrid 已加载，构造一个临时对象让右键菜单等交互能正常工作
  if (mapGrid.value) {
    return { id: selectedMapId.value, name: `Map ${selectedMapId.value}` }
  }
  return null
})

// ─── 数据加载 ────────────────────────────────────────────────────────────────
async function loadMaps() {
  loadingMaps.value = true
  try {
    const data = await invoke<MapInfo[]>('cirno_get_maps')
    maps.value = Array.isArray(data) ? data : []
    pushLog('INFO', '加载地图列表', `${maps.value.length} 张`, 'success')
  } catch (e) {
    pushLog('ERROR', '加载地图列表', String(e), 'fail')
  } finally {
    loadingMaps.value = false
  }
}

async function loadMapGrid(mapId: number) {
  loadingGrid.value = true
  mapGrid.value = null
  mapGridError.value = ''
  try {
    const data = await invoke<MapGrid>('cirno_get_map_grid', { mapId })
    mapGrid.value = data
    mapGridError.value = ''
    pushLog('INFO', '加载地图网格', `Map ${mapId} (${data.width}x${data.height})`, 'success')
    // 加载 blocked 格子（失败静默：非当前地图返回空数组是正常的）
    void loadBlockedCells(mapId)
  } catch (e) {
    mapGridError.value = String(e)
    pushLog('ERROR', '加载地图网格', `Map ${mapId}: ${e}`, 'fail')
    blockedCells.value = []
  } finally {
    loadingGrid.value = false
  }
}

async function loadBlockedCells(mapId: number) {
  try {
    const data = await invoke<BlockedCell[]>('cirno_get_map_blocked', { mapId })
    blockedCells.value = Array.isArray(data) ? data : []
  } catch {
    blockedCells.value = []
  }
}

async function refreshPlayer() {
  try {
    const data = await invoke<PlayerInfo>('cirno_get_player')
    updatePlayerPos(data)
  } catch {
    // 静默失败：每 2 秒轮询，频繁报错会刷屏
  }
}

// ─── 玩家位置更新（带过渡动画） ────────────────────────────────────────────────
function updatePlayerPos(info: PlayerInfo) {
  const prev = playerInfo.value
  playerInfo.value = info
  // 首次获取位置或地图发生变化时直接放置；同地图位置变化启动过渡动画
  if (!prev || prev.mapId !== info.mapId || !playerDisplayPos.value) {
    playerDisplayPos.value = { x: info.x, y: info.y }
    // 地图变化时立即重绘一次
    nextTick(() => drawPlayerLayer())
  } else {
    playerPrevPos = {
      x: playerDisplayPos.value?.x ?? info.x,
      y: playerDisplayPos.value?.y ?? info.y,
    }
    playerTargetPos = { x: info.x, y: info.y }
    playerTransitionStart = performance.now()
    // 启动动画循环
    if (playerAnimRafId == null) {
      playerAnimRafId = requestAnimationFrame(animLoop)
    }
  }
}

// ─── Canvas 渲染：基础层（地板 + 网格 + 阻挡墙 + 事件方块） ───────────────────
function drawBaseLayer() {
  const canvas = baseCanvasRef.value
  const grid = mapGrid.value
  if (!canvas || !grid) return

  const cs = cellSize.value
  const w = grid.width * cs
  const h = grid.height * cs
  canvas.width = w
  canvas.height = h

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // 深紫色背景（不可通行区域底色）
  ctx.fillStyle = '#0f0f24'
  ctx.fillRect(0, 0, w, h)

  // 1. 画地板（可通行格子）——方案二：用浅色背景区分可通行区域
  //    构造 blocked 集合便于 O(1) 查询
  const blocked = blockedCells.value
  const blockedSet = new Set<string>()
  for (const c of blocked) blockedSet.add(`${c.x},${c.y}`)

  // 地板色（亮紫色），覆盖所有非阻挡格子形成"轮廓"
  ctx.fillStyle = 'rgba(120, 110, 180, 0.18)'
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (!blockedSet.has(`${x},${y}`)) {
        ctx.fillRect(x * cs, y * cs, cs, cs)
      }
    }
  }

  // 2. 网格线（半透明紫色，覆盖在地板之上）
  ctx.strokeStyle = 'rgba(147, 112, 219, 0.25)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 0; x <= grid.width; x++) {
    const px = x * cs + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, h)
  }
  for (let y = 0; y <= grid.height; y++) {
    const py = y * cs + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(w, py)
  }
  ctx.stroke()

  // 每 5 格加强一次主网格线
  ctx.strokeStyle = 'rgba(147, 112, 219, 0.45)'
  ctx.beginPath()
  for (let x = 0; x <= grid.width; x += 5) {
    const px = x * cs + 0.5
    ctx.moveTo(px, 0)
    ctx.lineTo(px, h)
  }
  for (let y = 0; y <= grid.height; y += 5) {
    const py = y * cs + 0.5
    ctx.moveTo(0, py)
    ctx.lineTo(w, py)
  }
  ctx.stroke()

  // 3. 阻挡墙（建筑/隔挡物）——深色实体 + 亮色描边 + 斜线纹理
  //    斜线纹理让墙体看上去像建筑，与浅色地板形成强对比
  if (blocked.length > 0) {
    for (const cell of blocked) {
      const px = cell.x * cs
      const py = cell.y * cs

      // 实体填充（深棕红，像砖墙）
      ctx.fillStyle = 'rgba(70, 35, 50, 0.85)'
      ctx.fillRect(px, py, cs, cs)

      // 斜线纹理（45°）
      ctx.strokeStyle = 'rgba(200, 120, 130, 0.35)'
      ctx.lineWidth = 1
      ctx.beginPath()
      const step = Math.max(4, cs / 4)
      for (let off = -cs; off < cs * 2; off += step) {
        ctx.moveTo(px + off, py)
        ctx.lineTo(px + off + cs, py + cs)
      }
      ctx.save()
      ctx.beginPath()
      ctx.rect(px, py, cs, cs)
      ctx.clip()
      ctx.beginPath()
      for (let off = -cs; off < cs * 2; off += step) {
        ctx.moveTo(px + off, py)
        ctx.lineTo(px + off + cs, py + cs)
      }
      ctx.stroke()
      ctx.restore()

      // 亮色描边（让墙体边界明显）
      ctx.strokeStyle = 'rgba(255, 140, 160, 0.7)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(px + 0.75, py + 0.75, cs - 1.5, cs - 1.5)
    }
  }

  // 4. 事件位置（黄色方块）
  const events = grid.events ?? []
  for (const ev of events) {
    const px = ev.x * cs
    const py = ev.y * cs
    const inset = Math.max(3, cs / 6)
    ctx.fillStyle = 'rgba(255, 215, 0, 0.85)'
    ctx.fillRect(px + inset, py + inset, cs - inset * 2, cs - inset * 2)
    ctx.strokeStyle = 'rgba(255, 235, 100, 1)'
    ctx.lineWidth = 1
    ctx.strokeRect(px + inset + 0.5, py + inset + 0.5, cs - inset * 2 - 1, cs - inset * 2 - 1)
  }

  // 同步玩家层 canvas 尺寸（设置 width/height 会清空画布）
  const pc = playerCanvasRef.value
  if (pc) {
    pc.width = w
    pc.height = h
  }
}

// ─── Canvas 渲染：玩家位置层 ──────────────────────────────────────────────────
// 与事件方块同风格（实心方块 + 描边），但用不同颜色区分玩家
function drawPlayerLayer() {
  const canvas = playerCanvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, canvas.width, canvas.height)

  const player = playerInfo.value
  const display = playerDisplayPos.value
  if (!player || !display) return
  // 仅当玩家所在地图就是当前选中地图时才绘制
  if (selectedMapId.value == null || player.mapId !== selectedMapId.value) return

  const cs = cellSize.value
  // 像素坐标（连续值，用于过渡动画）
  const px = display.x * cs
  const py = display.y * cs

  // 玩家方块（橙色实心 + 描边），与事件方块（黄色）同风格但换色
  const inset = Math.max(3, cs / 6)
  ctx.fillStyle = 'rgba(255, 120, 60, 0.9)'
  ctx.fillRect(px + inset, py + inset, cs - inset * 2, cs - inset * 2)
  ctx.strokeStyle = 'rgba(255, 200, 150, 1)'
  ctx.lineWidth = 1.5
  ctx.strokeRect(px + inset, py + inset, cs - inset * 2, cs - inset * 2)

  // 朝向指示（小三角形，指向玩家朝向方向）
  // RPG Maker: 1=下 2=左 3=右 4=上；兼容 0=下
  if (cs >= 12) {
    const dirAngles: Record<number, number> = {
      0: Math.PI / 2,
      1: Math.PI / 2,
      2: Math.PI,
      3: 0,
      4: -Math.PI / 2,
    }
    const angle = dirAngles[player.direction] ?? Math.PI / 2
    const cx = px + cs / 2
    const cy = py + cs / 2
    const r = Math.max(2, cs / 8)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(cx + Math.cos(angle) * r * 2, cy + Math.sin(angle) * r * 2)
    ctx.lineTo(cx + Math.cos(angle + 2.5) * r, cy + Math.sin(angle + 2.5) * r)
    ctx.lineTo(cx + Math.cos(angle - 2.5) * r, cy + Math.sin(angle - 2.5) * r)
    ctx.closePath()
    ctx.fill()
  }
}

// ─── 动画循环（位置过渡动画） ──────────────────────────────────────────────────
// 玩家位置已不再脉冲高亮，只在位置变化过渡期间重绘以节省 CPU
function animLoop() {
  const now = performance.now()
  const elapsed = now - playerTransitionStart
  if (elapsed < PLAYER_TRANSITION_MS && playerDisplayPos.value) {
    const t = elapsed / PLAYER_TRANSITION_MS
    const ease = 1 - Math.pow(1 - t, 3) // ease-out cubic
    playerDisplayPos.value = {
      x: playerPrevPos.x + (playerTargetPos.x - playerPrevPos.x) * ease,
      y: playerPrevPos.y + (playerTargetPos.y - playerPrevPos.y) * ease,
    }
    drawPlayerLayer()
    playerAnimRafId = requestAnimationFrame(animLoop)
  } else if (playerDisplayPos.value) {
    playerDisplayPos.value = { x: playerTargetPos.x, y: playerTargetPos.y }
    drawPlayerLayer()
    // 过渡完成，停止动画循环
    playerAnimRafId = null
  }
}

// ─── 交互：选择地图 ──────────────────────────────────────────────────────────
function selectMap(id: number) {
  if (selectedMapId.value === id) return
  selectedMapId.value = id
}

// ─── 交互：定位到玩家当前位置 ──────────────────────────────────────────────────
async function locateToPlayer() {
  // 先强制刷新一次玩家位置，避免数据过期导致定位到错误地图
  await refreshPlayer()
  const targetMapId = playerInfo.value?.mapId
  if (targetMapId == null || targetMapId < 0) {
    return
  }

  // 选中玩家所在地图
  selectMap(targetMapId)
  // 标记需要在 grid 加载完后滚动到玩家位置
  pendingScrollToPlayer = true

  // 若已是当前地图（selectMap 未触发 watch），直接尝试滚动
  if (selectedMapId.value === targetMapId && mapGrid.value) {
    await nextTick()
    scrollToPlayer()
  }

  // 滚动地图列表到选中项（让用户看到当前地图在列表中的位置）
  await nextTick()
  scrollMapListToSelected()
}

// 将左侧地图列表滚动到当前选中地图项
function scrollMapListToSelected() {
  if (selectedMapId.value == null) return
  const container = document.querySelector('.maps-list-scroll') as HTMLElement | null
  if (!container) return
  const activeEl = container.querySelector('.map-item-active') as HTMLElement | null
  if (activeEl) {
    activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
}

function scrollToPlayer() {
  const wrapper = canvasWrapperRef.value
  const player = playerInfo.value
  if (!wrapper || !player) return
  const cs = cellSize.value
  const px = player.x * cs
  const py = player.y * cs
  wrapper.scrollLeft = px - wrapper.clientWidth / 2 + cs / 2
  wrapper.scrollTop = py - wrapper.clientHeight / 2 + cs / 2
}

// ─── 滚轮缩放（以鼠标位置为中心） ────────────────────────────────────────────────
function onCanvasWheel(e: WheelEvent) {
  e.preventDefault()
  const wrapper = canvasWrapperRef.value
  const canvas = baseCanvasRef.value
  if (!wrapper || !canvas) return

  const oldScale = viewScale.value
  const newScale = Math.max(
    MIN_SCALE,
    Math.min(MAX_SCALE, oldScale + (e.deltaY > 0 ? -SCALE_STEP : SCALE_STEP)),
  )
  if (newScale === oldScale) return

  // 记录鼠标指向的"格子坐标"（与缩放无关的稳定坐标）
  const canvasRect = canvas.getBoundingClientRect()
  const cellX = (e.clientX - canvasRect.left) / cellSize.value
  const cellY = (e.clientY - canvasRect.top) / cellSize.value

  // 鼠标在 wrapper 视口中的位置（用于恢复 scroll 时维持鼠标指向同一处）
  const wrapperRect = wrapper.getBoundingClientRect()
  const mxInWrapper = e.clientX - wrapperRect.left
  const myInWrapper = e.clientY - wrapperRect.top

  viewScale.value = newScale

  // 重绘后让鼠标仍指向同一格子坐标
  nextTick(() => {
    const newCs = CELL_SIZE * baseFitScale.value * newScale
    const canvasStage = canvas.parentElement as HTMLElement | null
    if (!canvasStage) return
    // canvas-stage 在 wrapper 中的 offset（含 padding/居中）
    const stageOffsetLeft = canvasStage.offsetLeft
    const stageOffsetTop = canvasStage.offsetTop
    // 期望 scrollLeft = stageOffsetLeft - mxInWrapper + cellX * newCs
    wrapper.scrollLeft = stageOffsetLeft - mxInWrapper + cellX * newCs
    wrapper.scrollTop = stageOffsetTop - myInWrapper + cellY * newCs
  })
}

function zoomReset() {
  viewScale.value = 1
}

function zoomIn() {
  viewScale.value = Math.min(MAX_SCALE, viewScale.value + SCALE_STEP)
}

function zoomOut() {
  viewScale.value = Math.max(MIN_SCALE, viewScale.value - SCALE_STEP)
}

// ─── 交互：Canvas 鼠标事件（左键拖动平移 / hover 坐标） ────────────────────────
function onCanvasMouseDown(e: MouseEvent) {
  if (e.button !== 0) return // 只处理左键
  const wrapper = canvasWrapperRef.value
  if (!wrapper) return
  isDragging.value = true
  dragStartX = e.clientX
  dragStartY = e.clientY
  dragStartScrollX = wrapper.scrollLeft
  dragStartScrollY = wrapper.scrollTop
  e.preventDefault()
}

function onCanvasMouseMove(e: MouseEvent) {
  // 拖动模式：更新 scroll，不更新 hover 坐标避免抖动
  if (isDragging.value) {
    const wrapper = canvasWrapperRef.value
    if (!wrapper) return
    const dx = e.clientX - dragStartX
    const dy = e.clientY - dragStartY
    wrapper.scrollLeft = dragStartScrollX - dx
    wrapper.scrollTop = dragStartScrollY - dy
    return
  }
  // 非拖动模式：原有 hover 逻辑
  const canvas = baseCanvasRef.value
  const grid = mapGrid.value
  if (!canvas || !grid) return
  const rect = canvas.getBoundingClientRect()
  const gx = Math.floor((e.clientX - rect.left) / cellSize.value)
  const gy = Math.floor((e.clientY - rect.top) / cellSize.value)
  if (gx >= 0 && gx < grid.width && gy >= 0 && gy < grid.height) {
    hoverCoord.value = { x: gx, y: gy }
    // 检查是否 hover 在事件上
    const ev = (grid.events ?? []).find((it) => it.x === gx && it.y === gy)
    hoveredEvent.value = ev ?? null
    if (ev) {
      tooltipPos.value = { x: e.clientX, y: e.clientY }
    }
  } else {
    hoverCoord.value = null
    hoveredEvent.value = null
  }
}

function onCanvasMouseUp() {
  isDragging.value = false
}

function onCanvasMouseLeave() {
  isDragging.value = false
  hoverCoord.value = null
  hoveredEvent.value = null
}

// ─── 交互：右键菜单 ──────────────────────────────────────────────────────────
function onCanvasContextMenu(e: MouseEvent) {
  e.preventDefault()
  const canvas = baseCanvasRef.value
  const grid = mapGrid.value
  // 不再依赖 selectedMap.value（玩家可能在 MapInfos 未注册的地图上）
  if (!canvas || !grid || selectedMapId.value == null) return
  const rect = canvas.getBoundingClientRect()
  const x = Math.floor((e.clientX - rect.left) / cellSize.value)
  const y = Math.floor((e.clientY - rect.top) / cellSize.value)
  if (x < 0 || x >= grid.width || y < 0 || y >= grid.height) return

  const mapName = selectedMap.value?.name || `Map ${selectedMapId.value}`
  contextMenuTarget.value = {
    mapId: selectedMapId.value,
    mapName,
    x,
    y,
  }
  contextMenuX.value = e.clientX
  contextMenuY.value = e.clientY
  contextMenuVisible.value = true
}

async function onContextMenuSelect(key: string) {
  contextMenuVisible.value = false
  if (!contextMenuTarget.value) return
  const { mapId, x, y } = contextMenuTarget.value
  if (key === 'teleport') {
    // 右键菜单本身已是确认，直接瞬移不再二次确认
    await doTeleport(mapId, x, y)
  } else if (key === 'startEvent') {
    // 查找点击格子上的事件并启动
    const ev = mapGrid.value?.events?.find((e) => e.x === x && e.y === y)
    if (ev) {
      await startEvent(ev)
    } else {
      message.warning('该位置没有事件')
    }
  } else if (key === 'copy') {
    try {
      await navigator.clipboard.writeText(`(${x}, ${y})`)
      message.success(`已复制坐标 (${x}, ${y})`)
    } catch {
      message.error('复制失败')
    }
  }
  contextMenuTarget.value = null
}

// ─── 瞬移 ────────────────────────────────────────────────────────────────────
async function doTeleport(mapId: number, x: number, y: number) {
  teleporting.value = true
  try {
    await invoke('cirno_teleport', { mapId, x, y })
    pushLog('INFO', '瞬移', `Map ${mapId} (${x}, ${y})`, 'success')
    // 等待游戏处理瞬移后再刷新玩家位置
    await new Promise((r) => setTimeout(r, TELEPORT_SETTLE_MS))
    await refreshPlayer()
  } catch (e) {
    pushLog('ERROR', '瞬移', `Map ${mapId} (${x}, ${y}): ${e}`, 'fail')
  } finally {
    teleporting.value = false
  }
}

function confirmTeleport() {
  if (!confirmTarget.value || teleporting) return
  const { mapId, x, y } = confirmTarget.value
  confirmVisible.value = false
  void doTeleport(mapId, x, y)
}

function cancelTeleport() {
  confirmVisible.value = false
  confirmTarget.value = null
}

function teleportToEvent(ev: { id: number; x: number; y: number; name: string }) {
  if (!selectedMap.value || teleporting) return
  confirmTarget.value = {
    mapId: selectedMap.value.id,
    mapName: selectedMap.value.name || `Map ${selectedMap.value.id}`,
    x: ev.x,
    y: ev.y,
  }
  confirmVisible.value = true
}

// 启动事件（仅当前地图可启动，非当前地图会自动失败）
async function startEvent(ev: { id: number; name: string }) {
  try {
    await invoke('cirno_start_event', { eventId: ev.id })
    message.success(`已启动事件 #${ev.id} ${ev.name || ''}`)
    pushLog('INFO', '启动事件', `#${ev.id} ${ev.name}`, 'success')
  } catch (e) {
    message.error(`启动失败: ${e}`)
    pushLog('ERROR', '启动事件', `#${ev.id}`, 'fail')
  }
}

function doManualTeleport() {
  if (teleporting) return
  if (manualMapId.value == null || manualX.value == null || manualY.value == null) return
  const mapName =
    maps.value.find((m) => m.id === manualMapId.value)?.name ?? `Map ${manualMapId.value}`
  confirmTarget.value = {
    mapId: manualMapId.value,
    mapName,
    x: manualX.value,
    y: manualY.value,
  }
  confirmVisible.value = true
}

function teleportToCenter() {
  if (!selectedMap.value || !mapGrid.value || teleporting) return
  const cx = Math.floor(mapGrid.value.width / 2)
  const cy = Math.floor(mapGrid.value.height / 2)
  confirmTarget.value = {
    mapId: selectedMap.value.id,
    mapName: selectedMap.value.name || `Map ${selectedMap.value.id}`,
    x: cx,
    y: cy,
  }
  confirmVisible.value = true
}

// ─── 生命周期：轮询与动画 ──────────────────────────────────────────────────────
let playerTimer: number | null = null

function startPolling() {
  stopPolling()
  playerTimer = window.setInterval(() => {
    void refreshPlayer()
  }, PLAYER_REFRESH_INTERVAL)
}

function stopPolling() {
  if (playerTimer != null) {
    clearInterval(playerTimer)
    playerTimer = null
  }
}

function startAnimLoop() {
  // 玩家位置已不再脉冲高亮，初始进入时只重绘一次即可
  nextTick(() => drawPlayerLayer())
}

function stopAnimLoop() {
  if (playerAnimRafId != null) {
    cancelAnimationFrame(playerAnimRafId)
    playerAnimRafId = null
  }
}

// ─── Fit Scale 动态计算（100% = 刚好适应 wrapper 窗口） ───────────────────────
// baseFitScale 让地图在 viewScale=1 时刚好完全显示在 wrapper 中（取宽高较小比例）
// 窗口大小变化时 ResizeObserver 触发重算，自动跟随程序窗口缩放
let resizeObserver: ResizeObserver | null = null

function recalcFitScale() {
  const wrapper = canvasWrapperRef.value
  const grid = mapGrid.value
  if (!wrapper || !grid || grid.width === 0 || grid.height === 0) return
  const availW = Math.max(1, wrapper.clientWidth - WRAPPER_PADDING)
  const availH = Math.max(1, wrapper.clientHeight - WRAPPER_PADDING)
  const sx = availW / (grid.width * CELL_SIZE)
  const sy = availH / (grid.height * CELL_SIZE)
  const fit = Math.min(sx, sy)
  baseFitScale.value = fit > 0 ? fit : 1
}

function startResizeObserver() {
  const wrapper = canvasWrapperRef.value
  if (!wrapper || typeof ResizeObserver === 'undefined') return
  if (resizeObserver) return
  resizeObserver = new ResizeObserver(() => {
    recalcFitScale()
  })
  resizeObserver.observe(wrapper)
}

function stopResizeObserver() {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
}

// ─── Watchers ────────────────────────────────────────────────────────────────
// 选中地图变化时重新加载 grid 并重置画布滚动
watch(selectedMapId, (id) => {
  if (id != null) void loadMapGrid(id)
  if (canvasWrapperRef.value) {
    canvasWrapperRef.value.scrollTop = 0
    canvasWrapperRef.value.scrollLeft = 0
  }
})

// mapGrid 变化时重绘基础层 + 重置缩放为 100% fit + 重算 fitScale
watch(mapGrid, () => {
  // 切地图后重置 viewScale=1（让新地图刚好 fit window）
  viewScale.value = 1
  nextTick(() => {
    recalcFitScale()
    drawBaseLayer()
  })
})

// blockedCells 变化时重绘基础层
watch(blockedCells, () => {
  nextTick(() => drawBaseLayer())
})

// viewScale 变化时重绘基础层（玩家层由动画循环自动重绘）
watch(viewScale, () => {
  nextTick(() => {
    drawBaseLayer()
    drawPlayerLayer()
  })
})

// baseFitScale 变化时（窗口 resize / 切地图）重绘基础层
watch(baseFitScale, () => {
  nextTick(() => {
    drawBaseLayer()
    drawPlayerLayer()
  })
})

// grid 加载完后若标记了需要滚动到玩家位置则执行
watch(mapGrid, (grid) => {
  if (!grid || !pendingScrollToPlayer) return
  pendingScrollToPlayer = false
  nextTick(() => scrollToPlayer())
})

// ─── 生命周期钩子 ────────────────────────────────────────────────────────────
onMounted(async () => {
  // 并行加载地图列表和玩家位置
  await Promise.all([loadMaps(), refreshPlayer()])
  // 默认选中：优先玩家当前地图，否则第一张
  if (selectedMapId.value == null) {
    const target = playerInfo.value?.mapId ?? maps.value[0]?.id
    if (target != null) selectedMapId.value = target
  }
  // 等待 canvas wrapper 渲染完毕后启动 ResizeObserver 并计算初始 fitScale
  await nextTick()
  recalcFitScale()
  startResizeObserver()
  startPolling()
  startAnimLoop()
})

// keep-alive 重新激活时恢复轮询和动画
onActivated(() => {
  startPolling()
  startAnimLoop()
  // 重新激活时 wrapper 已存在，重新观察并重算 fitScale
  nextTick(() => {
    recalcFitScale()
    startResizeObserver()
  })
})

// keep-alive 隐藏时停止轮询和动画，避免后台开销
onDeactivated(() => {
  stopPolling()
  stopAnimLoop()
  stopResizeObserver()
})

onUnmounted(() => {
  stopPolling()
  stopAnimLoop()
  stopResizeObserver()
})
</script>

<template>
  <div class="maps-tab h-full flex">
    <!-- 左侧：地图列表 -->
    <aside class="maps-list-panel flex flex-col">
      <div class="panel-header">
        <span class="panel-title">地图列表</span>
        <span class="panel-count">{{ maps.length }}</span>
      </div>
      <div class="search-box">
        <n-input
          v-model:value="searchKeyword"
          size="small"
          placeholder="按名称或 ID 搜索"
          clearable
        />
      </div>
      <div class="maps-list-scroll">
        <div v-if="loadingMaps && maps.length === 0" class="empty-hint">加载中...</div>
        <div v-else-if="filteredMaps.length === 0" class="empty-hint">无匹配地图</div>
        <div
          v-for="map in filteredMaps"
          :key="map.id"
          class="map-item"
          :class="{
            'map-item-active': map.id === selectedMapId,
            'map-item-current': map.id === playerInfo?.mapId,
          }"
          @click="selectMap(map.id)"
        >
          <span class="map-id">#{{ map.id }}</span>
          <span class="map-name">{{ map.name || '(未命名)' }}</span>
          <span
            v-if="map.id === playerInfo?.mapId"
            class="current-mark"
            title="玩家当前位置"
          >●</span>
        </div>
      </div>
    </aside>

    <!-- 中间：地图网格画布 -->
    <section class="map-canvas-panel flex flex-col">
      <div class="canvas-header">
        <div class="canvas-title">
          <span v-if="selectedMap" class="title-name">{{ selectedMap.name || '(未命名)' }}</span>
          <span v-else class="text-muted">未选择地图</span>
          <span v-if="mapGrid" class="canvas-size">{{ mapGrid.width }} x {{ mapGrid.height }}</span>
        </div>
        <div class="canvas-info">
          <span v-if="hoverCoord" class="hover-coord">
            格子: ({{ hoverCoord.x }}, {{ hoverCoord.y }})
          </span>
          <span v-else-if="playerInfo" class="player-coord">
            玩家: Map {{ playerInfo.mapId }} ({{ playerInfo.x }}, {{ playerInfo.y }})
          </span>
          <div class="zoom-controls">
            <button class="zoom-btn" title="缩小" :disabled="viewScale <= MIN_SCALE" @click="zoomOut">−</button>
            <button class="zoom-btn zoom-display" title="重置缩放" @click="zoomReset">{{ Math.round(viewScale * 100) }}%</button>
            <button class="zoom-btn" title="放大" :disabled="viewScale >= MAX_SCALE" @click="zoomIn">+</button>
          </div>
          <button
            class="locate-btn"
            :disabled="!playerInfo"
            :title="playerInfo ? '定位到玩家当前位置' : '暂无玩家位置'"
            @click="locateToPlayer"
          >
            <span class="locate-icon">◎</span>
            <span>定位到当前位置</span>
          </button>
        </div>
      </div>
      <div
        ref="canvasWrapperRef"
        class="canvas-wrapper"
        @mouseup="onCanvasMouseUp"
      >
        <div v-if="mapGridError" class="empty-hint error-hint">
          <div>加载地图数据失败</div>
          <div class="error-detail">{{ mapGridError }}</div>
          <button class="retry-btn" @click="selectedMapId && loadMapGrid(selectedMapId)">重试</button>
        </div>
        <div v-else-if="loadingGrid" class="empty-hint">加载地图数据...</div>
        <div v-else-if="!mapGrid" class="empty-hint">请从左侧选择地图</div>
        <div
          v-else
          class="canvas-stage"
          :style="{ cursor: isDragging ? 'grabbing' : 'grab' }"
        >
          <canvas
            ref="baseCanvasRef"
            class="base-canvas"
            @mousedown="onCanvasMouseDown"
            @mousemove="onCanvasMouseMove"
            @mouseup="onCanvasMouseUp"
            @mouseleave="onCanvasMouseLeave"
            @contextmenu="onCanvasContextMenu"
            @wheel="onCanvasWheel"
          />
          <canvas ref="playerCanvasRef" class="player-canvas" />
        </div>
      </div>
      <div class="canvas-legend">
        <span class="legend-item">
          <span class="legend-square player-dot"></span>玩家
        </span>
        <span class="legend-item">
          <span class="legend-square event-dot"></span>事件
        </span>
        <span class="legend-item">
          <span class="legend-square blocked-dot"></span>建筑/隔挡
        </span>
        <span class="legend-item">
          <span class="legend-square floor-dot"></span>地板
        </span>
        <span class="legend-hint">左键拖动 / 滚轮缩放 / 右键瞬移</span>
      </div>
    </section>

    <!-- 右侧：选中地图详情 -->
    <aside class="map-detail-panel flex flex-col">
      <div class="panel-header">
        <span class="panel-title">地图详情</span>
      </div>
      <div class="detail-scroll">
        <div v-if="!selectedMap" class="empty-hint">未选择地图</div>
        <template v-else>
          <!-- 基础信息 -->
          <div class="detail-section">
            <div class="detail-row">
              <span class="detail-label">ID</span>
              <span class="detail-value">{{ selectedMap.id }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">名称</span>
              <span class="detail-value">{{ selectedMap.name || '(未命名)' }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">尺寸</span>
              <span class="detail-value">
                {{ mapGrid ? `${mapGrid.width} x ${mapGrid.height}` : '-' }}
              </span>
            </div>
            <div class="detail-row">
              <span class="detail-label">事件</span>
              <span class="detail-value">{{ mapGrid?.events?.length ?? 0 }}</span>
            </div>
            <div class="detail-row">
              <span class="detail-label">隔挡</span>
              <span class="detail-value">{{ blockedCells.length }}</span>
            </div>
          </div>

          <!-- 事件列表 -->
          <div class="detail-section">
            <div class="section-subtitle">事件列表</div>
            <div v-if="!mapGrid?.events?.length" class="empty-hint small">无事件</div>
            <div v-else class="events-list">
              <div
                v-for="ev in mapGrid.events"
                :key="ev.id"
                class="event-item"
                @click="teleportToEvent(ev)"
              >
                <span class="event-id">#{{ ev.id }}</span>
                <span class="event-name">{{ ev.name || '(未命名)' }}</span>
                <span class="event-coord">({{ ev.x }},{{ ev.y }})</span>
                <button
                  class="event-start-btn"
                  title="启动事件"
                  @click.stop="startEvent(ev)"
                >▶</button>
              </div>
            </div>
          </div>

          <!-- 手动瞬移 -->
          <div class="detail-section">
            <div class="section-subtitle">手动瞬移</div>
            <div class="manual-inputs">
              <div class="input-group">
                <label>MapID</label>
                <n-input-number
                  v-model:value="manualMapId"
                  size="small"
                  :show-button="false"
                  placeholder="ID"
                />
              </div>
              <div class="input-group">
                <label>X</label>
                <n-input-number
                  v-model:value="manualX"
                  size="small"
                  :show-button="false"
                  placeholder="X"
                />
              </div>
              <div class="input-group">
                <label>Y</label>
                <n-input-number
                  v-model:value="manualY"
                  size="small"
                  :show-button="false"
                  placeholder="Y"
                />
              </div>
            </div>
            <n-button
              size="small"
              block
              :disabled="manualMapId == null || manualX == null || manualY == null || teleporting"
              @click="doManualTeleport"
            >
              瞬移
            </n-button>
            <n-button
              size="small"
              block
              class="mt-2"
              :disabled="!mapGrid || teleporting"
              @click="teleportToCenter"
            >
              瞬移到当前地图中心
            </n-button>
          </div>
        </template>
      </div>
    </aside>

    <!-- 确认对话框（Teleport 到 body 避免 z-index/overflow 问题） -->
    <teleport to="body">
      <div v-if="confirmVisible" class="confirm-overlay" @click.self="cancelTeleport">
        <div class="confirm-dialog">
          <div class="confirm-title">确认瞬移</div>
          <div class="confirm-body">
            <template v-if="confirmTarget">
              将瞬移到
              <span class="confirm-highlight">
                {{ confirmTarget.mapName }} ({{ confirmTarget.x }}, {{ confirmTarget.y }})
              </span>
              ？
            </template>
          </div>
          <div class="confirm-actions">
            <button class="confirm-btn cancel" :disabled="teleporting" @click="cancelTeleport">
              取消
            </button>
            <button
              class="confirm-btn ok"
              :disabled="teleporting"
              @click="confirmTeleport"
            >
              {{ teleporting ? '处理中...' : '确认' }}
            </button>
          </div>
        </div>
      </div>
    </teleport>

    <!-- 右键操作菜单 -->
    <n-dropdown
      placement="bottom-start"
      trigger="manual"
      :x="contextMenuX"
      :y="contextMenuY"
      :options="contextMenuOptions"
      v-model:show="contextMenuVisible"
      @select="onContextMenuSelect"
    />

    <!-- 事件 hover 提示框（跟随鼠标） -->
    <teleport to="body">
      <div
        v-if="hoveredEvent"
        class="event-tooltip"
        :style="{ left: tooltipPos.x + 14 + 'px', top: tooltipPos.y + 14 + 'px' }"
      >
        <div class="tooltip-id">#{{ hoveredEvent.id }} {{ hoveredEvent.name || '(未命名)' }}</div>
        <div class="tooltip-coord">坐标: ({{ hoveredEvent.x }}, {{ hoveredEvent.y }})</div>
      </div>
    </teleport>
  </div>
</template>

<style lang="scss" scoped>
.maps-tab {
  width: 100%;
  background: var(--bg-color);
  font-size: 13px;
  color: var(--text-color);
}

// ─── 通用面板样式 ────────────────────────────────────────────────────────────
.maps-list-panel,
.map-detail-panel {
  background: linear-gradient(180deg, var(--color-bg-panel) 0%, var(--color-bg-dark) 100%);
  flex-shrink: 0;
}

.maps-list-panel {
  width: 240px;
  border-right: 1px solid var(--color-border-purple-2);
}

.map-detail-panel {
  width: 280px;
  border-left: 1px solid var(--color-border-purple-2);
}

.panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 12px;
  border-bottom: 1px solid var(--color-border-purple-2);
  background: rgba(0, 0, 0, 0.18);
  flex-shrink: 0;
}

.panel-title {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.5px;
  color: var(--color-secondary-light);
}

.panel-count {
  font-size: 11px;
  color: var(--text-color-2);
  background: var(--color-bg-purple);
  padding: 1px 8px;
  border-radius: 8px;
  font-family: ui-monospace, monospace;
}

// ─── 搜索框 ──────────────────────────────────────────────────────────────────
.search-box {
  padding: 8px 10px;
  border-bottom: 1px solid var(--color-border-purple-2);
  flex-shrink: 0;
}

// ─── 地图列表 ────────────────────────────────────────────────────────────────
.maps-list-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}

.map-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  cursor: pointer;
  border-left: 2px solid transparent;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: var(--color-bg-purple-subtle);
  }

  &.map-item-active {
    background: var(--color-bg-purple);
    border-left-color: var(--color-secondary);
  }

  &.map-item-current .current-mark {
    color: var(--color-primary-light);
    text-shadow: 0 0 6px var(--color-shadow-pink);
  }
}

.map-id {
  font-size: 11px;
  color: var(--text-color-2);
  font-family: ui-monospace, monospace;
  min-width: 32px;
}

.map-name {
  flex: 1;
  font-size: 12px;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.current-mark {
  font-size: 10px;
  line-height: 1;
}

// ─── Canvas 中间面板 ─────────────────────────────────────────────────────────
.map-canvas-panel {
  flex: 1;
  min-width: 0;
}

.canvas-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px;
  border-bottom: 1px solid var(--color-border-purple-2);
  background: rgba(0, 0, 0, 0.18);
  height: 36px;
  flex-shrink: 0;
}

.canvas-title {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-color);

  .title-name {
    font-weight: 500;
  }
}

.canvas-size {
  font-size: 11px;
  color: var(--text-color-2);
  font-family: ui-monospace, monospace;
  padding: 1px 6px;
  background: var(--color-bg-purple-subtle);
  border-radius: 4px;
}

.canvas-info {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 11px;
  color: var(--text-color-2);
  font-family: ui-monospace, monospace;
}

.hover-coord {
  color: var(--color-primary-light);
}

.player-coord {
  color: #ff8a8a;
}

.locate-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  font-size: 11px;
  font-family: inherit;
  color: var(--color-primary-light);
  background: rgba(255, 143, 163, 0.1);
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s ease;

  .locate-icon {
    font-size: 12px;
    line-height: 1;
  }

  &:hover:not(:disabled) {
    background: rgba(255, 143, 163, 0.25);
    box-shadow: 0 0 8px var(--color-shadow-pink);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.zoom-controls {
  display: inline-flex;
  align-items: center;
  gap: 0;
  border: 1px solid var(--color-border-purple-3);
  border-radius: 4px;
  overflow: hidden;
  background: rgba(0, 0, 0, 0.2);
}

.zoom-btn {
  min-width: 24px;
  height: 22px;
  padding: 0 6px;
  font-size: 11px;
  font-family: ui-monospace, monospace;
  color: var(--text-color);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: background 0.15s ease;

  &:hover:not(:disabled) {
    background: rgba(147, 112, 219, 0.25);
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  &.zoom-display {
    min-width: 48px;
    border-left: 1px solid var(--color-border-purple-3);
    border-right: 1px solid var(--color-border-purple-3);
    color: var(--color-primary-light);
  }
}

.canvas-wrapper {
  flex: 1;
  overflow: auto;
  position: relative;
  padding: 12px;
  text-align: center;
}

.canvas-stage {
  display: inline-block;
  position: relative;
  text-align: left;
  box-shadow: 0 0 0 1px var(--color-border-purple-3), 0 4px 16px rgba(0, 0, 0, 0.4);
}

.base-canvas {
  display: block;
}

.player-canvas {
  position: absolute;
  top: 0;
  left: 0;
  pointer-events: none;
}

// ─── Canvas 图例 ─────────────────────────────────────────────────────────────
.canvas-legend {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 6px 16px;
  border-top: 1px solid var(--color-border-purple-2);
  background: rgba(0, 0, 0, 0.18);
  font-size: 11px;
  color: var(--text-color-2);
  flex-shrink: 0;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;

  &.player-dot {
    background: rgba(255, 120, 60, 0.9);
    border: 1px solid rgba(255, 200, 150, 1);
  }
}

.legend-square {
  display: inline-block;
  width: 8px;
  height: 8px;

  &.player-dot {
    background: rgba(255, 120, 60, 0.9);
    border: 1px solid rgba(255, 200, 150, 1);
  }

  &.event-dot {
    background: rgba(255, 215, 0, 0.85);
    border: 1px solid rgba(255, 235, 100, 1);
  }

  &.blocked-dot {
    background: rgba(70, 35, 50, 0.85);
    border: 1px solid rgba(255, 140, 160, 0.7);
  }

  &.floor-dot {
    background: rgba(120, 110, 180, 0.35);
    border: 1px solid rgba(147, 112, 219, 0.45);
  }
}

.legend-hint {
  margin-left: auto;
  color: var(--text-color-3);
  font-style: italic;
}

// ─── 右侧详情 ────────────────────────────────────────────────────────────────
.detail-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.detail-section {
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-border-purple-2);

  &:last-child {
    border-bottom: none;
    margin-bottom: 0;
  }
}

.detail-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 5px 0;
  font-size: 12px;
}

.detail-label {
  color: var(--text-color-2);
}

.detail-value {
  color: var(--text-color);
  font-family: ui-monospace, monospace;
  max-width: 60%;
  text-align: right;
  word-break: break-all;
}

.section-subtitle {
  font-size: 11px;
  font-weight: 600;
  color: var(--color-secondary-light);
  letter-spacing: 0.5px;
  margin-bottom: 8px;
}

.events-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: 240px;
  overflow-y: auto;
}

.event-item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  background: rgba(255, 215, 0, 0.05);
  border: 1px solid rgba(255, 215, 0, 0.18);
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    background: rgba(255, 215, 0, 0.14);
    border-color: rgba(255, 215, 0, 0.45);
    transform: translateX(2px);
  }
}

.event-id {
  font-size: 10px;
  color: #ffd700;
  font-family: ui-monospace, monospace;
  min-width: 28px;
}

.event-name {
  flex: 1;
  font-size: 11px;
  color: var(--text-color);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.event-coord {
  font-size: 10px;
  color: var(--text-color-2);
  font-family: ui-monospace, monospace;
}

.event-start-btn {
  flex-shrink: 0;
  width: 22px;
  height: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid rgba(255, 143, 163, 0.4);
  border-radius: 4px;
  background: rgba(255, 143, 163, 0.12);
  color: #ff8fa3;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    background: rgba(255, 143, 163, 0.3);
    border-color: rgba(255, 143, 163, 0.8);
    color: #ffb7c5;
  }

  &:active {
    transform: scale(0.92);
  }
}

.manual-inputs {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 6px;
  margin-bottom: 8px;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 3px;

  label {
    font-size: 10px;
    color: var(--text-color-2);
    letter-spacing: 0.3px;
  }
}

// ─── 提示文字 ────────────────────────────────────────────────────────────────
.empty-hint {
  padding: 24px 12px;
  text-align: center;
  color: var(--text-color-3);
  font-size: 12px;
  font-style: italic;

  &.small {
    padding: 8px;
    font-size: 11px;
  }
}

.error-hint {
  color: #ef4444;
}

.error-detail {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-color-3);
  font-family: ui-monospace, monospace;
  max-width: 400px;
  word-break: break-all;
}

.retry-btn {
  margin-top: 10px;
  padding: 4px 14px;
  background: rgba(255, 143, 163, 0.15);
  border: 1px solid var(--color-border-pink);
  border-radius: 4px;
  color: var(--color-primary-light);
  cursor: pointer;
  font-size: 11px;
  &:hover {
    background: rgba(255, 143, 163, 0.3);
  }
}

.text-muted {
  color: var(--text-color-2);
}

.mt-2 {
  margin-top: 8px;
}

// ─── 确认对话框 ──────────────────────────────────────────────────────────────
.confirm-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  backdrop-filter: blur(2px);
}

.confirm-dialog {
  width: 360px;
  background: var(--color-bg-dark);
  border: 1px solid var(--color-border-pink);
  border-radius: 8px;
  padding: 18px 20px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5), 0 0 16px rgba(255, 143, 163, 0.1);
}

.confirm-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-primary-light);
  margin-bottom: 10px;
}

.confirm-body {
  font-size: 13px;
  color: var(--text-color);
  margin-bottom: 18px;
  line-height: 1.6;
}

.confirm-highlight {
  color: var(--color-primary-light);
  font-family: ui-monospace, monospace;
  font-weight: 600;
}

.confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.confirm-btn {
  padding: 6px 18px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  border: 1px solid transparent;
  transition: all 0.15s ease;

  &.cancel {
    background: transparent;
    border-color: var(--color-border-purple-3);
    color: var(--text-color-2);

    &:hover:not(:disabled) {
      border-color: var(--color-border-purple-4);
      color: var(--text-color);
    }
  }

  &.ok {
    background: linear-gradient(135deg, var(--color-primary), var(--color-primary-deep));
    color: #fff;
    font-weight: 500;

    &:hover:not(:disabled) {
      box-shadow: 0 0 12px var(--color-shadow-pink);
    }
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

// ─── 事件 hover 提示框 ───────────────────────────────────────────────────────
.event-tooltip {
  position: fixed;
  z-index: 99999;
  pointer-events: none;
  background: var(--color-bg-deepest);
  border: 1px solid rgba(255, 215, 0, 0.5);
  border-radius: 4px;
  padding: 6px 10px;
  font-size: 11px;
  color: var(--text-color);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.5);
  max-width: 240px;

  .tooltip-id {
    color: #ffd700;
    font-weight: 500;
    margin-bottom: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tooltip-coord {
    color: var(--text-color-2);
    font-family: ui-monospace, monospace;
    font-size: 10px;
  }
}

// ─── 滚动条样式 ──────────────────────────────────────────────────────────────
.maps-list-scroll,
.detail-scroll,
.events-list,
.canvas-wrapper {
  &::-webkit-scrollbar {
    width: 6px;
    height: 6px;
  }

  &::-webkit-scrollbar-track {
    background: rgba(0, 0, 0, 0.2);
  }

  &::-webkit-scrollbar-thumb {
    background: var(--color-border-purple-4);
    border-radius: 3px;

    &:hover {
      background: var(--color-border-pink-hover);
    }
  }
}
</style>
