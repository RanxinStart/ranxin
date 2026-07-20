<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { RotateCcw, ChevronRight, ChevronDown, Plus, Pencil, Trash2, UserPlus, UserMinus, Crown } from 'lucide-vue-next'
import { useConfirm } from '@/composables/useConfirm'
import { usePlayers, type Player } from './composables/usePlayers'
import { useAuctionCalc, type AuctionConfig } from './composables/useAuctionCalc'
import PlayerDialog from './components/PlayerDialog.vue'

// 计算配置默认值
const defaultConfig: AuctionConfig = {
  auctionPrice: 100,
  feeRate: 0.10,
  mode: 'self',
  commissionRate: 0.00,
  marketValue: 500,
}

const config = ref<AuctionConfig>({ ...defaultConfig })
const roster = ref<Player[]>([])
const buyerId = ref<string | null>(null)

const { isValid, result } = useAuctionCalc(roster, buyerId, config)
const { players, loading: playersLoading, refresh, create, update, remove } = usePlayers()

const showFormula = ref<boolean>(true)
// 编辑中的玩家（用于 PlayerDialog 预填）
const editingPlayer = ref<Player | null>(null)
// 是否显示 PlayerDialog（新增/编辑共用）
const showPlayerDialog = ref<boolean>(false)

// 当前买家对象（用于汇总卡片显示昵称）
const buyer = computed<Player | null>(() => {
  if (!buyerId.value) return null
  return roster.value.find(p => p.id === buyerId.value) ?? null
})

onMounted(async () => {
  await refresh()
})

// ============ 玩家库操作 ============

async function openCreatePlayerDialog() {
  editingPlayer.value = null
  showPlayerDialog.value = true
}

async function openEditPlayerDialog(player: Player) {
  editingPlayer.value = player
  showPlayerDialog.value = true
}

async function handlePlayerDialogSubmit(payload: { nickname: string; notes: string | null }) {
  if (editingPlayer.value) {
    // 编辑模式
    const updated = await update(editingPlayer.value.id, {
      nickname: payload.nickname,
      notes: payload.notes,
    })
    // 如果该玩家在 roster 中，同步更新 roster 里的引用
    if (updated) {
      roster.value = roster.value.map(p => p.id === updated.id ? { ...p, nickname: updated.nickname, notes: updated.notes } : p)
    }
  } else {
    // 新增模式
    await create({ nickname: payload.nickname, notes: payload.notes ?? undefined })
  }
  showPlayerDialog.value = false
  editingPlayer.value = null
}

function handlePlayerDialogCancel() {
  showPlayerDialog.value = false
  editingPlayer.value = null
}

async function handleDeletePlayer(player: Player) {
  const ok = await useConfirm({
    title: '删除玩家',
    message: `确定要删除玩家「${player.nickname}」吗？该操作不可撤销。`,
    confirmText: '删除',
    variant: 'danger',
  })
  if (!ok) return
  const success = await remove(player.id)
  if (success) {
    // 同步从 roster 中移除
    removeFromRoster(player.id)
  }
}

// ============ 名单操作 ============

function addToRoster(player: Player) {
  if (roster.value.some(p => p.id === player.id)) return
  roster.value.push(player)
}

function removeFromRoster(playerId: string) {
  roster.value = roster.value.filter(p => p.id !== playerId)
  if (buyerId.value === playerId) {
    buyerId.value = null
  }
}

function setBuyer(playerId: string) {
  buyerId.value = playerId
}

function isInRoster(playerId: string): boolean {
  return roster.value.some(p => p.id === playerId)
}

// ============ 重置 ============

function resetDefaults() {
  config.value = { ...defaultConfig }
  roster.value = []
  buyerId.value = null
}

// ============ 数字格式化 ============

function fmt(n: number): string {
  // 保留 2 位小数，去掉尾随 0
  const s = n.toFixed(2)
  return s.replace(/\.?0+$/, '') || '0'
}
function fmtSigned(n: number): string {
  if (n > 0) return '+' + fmt(n)
  if (n < 0) return '-' + fmt(Math.abs(n))
  return '0'
}
</script>

<template>
  <div class="space-y-6">
    <!-- 顶部操作按钮：通过 Teleport 放到 ToolWrapper 标题同一行 -->
    <Teleport to="#tool-header-actions">
      <button
        type="button"
        @click="resetDefaults"
        class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-lg hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm focus:outline-none"
      >
        <RotateCcw class="w-4 h-4" />
        重置
      </button>
    </Teleport>

    <!-- 玩家库面板 -->
    <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
      <div class="flex items-center justify-between mb-4">
        <div>
          <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">玩家库</h3>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">长期持久化，可从下方勾选加入本次名单</p>
        </div>
        <button
          type="button"
          @click="openCreatePlayerDialog"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-lg hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm"
        >
          <Plus class="w-4 h-4" />
          新增玩家
        </button>
      </div>

      <!-- 加载中 -->
      <div v-if="playersLoading" class="text-center py-8 text-gray-500 dark:text-gray-400 text-sm">
        加载中...
      </div>

      <!-- 空状态 -->
      <div v-else-if="players.length === 0" class="text-center py-8">
        <p class="text-gray-500 dark:text-gray-400 text-sm">还没有玩家，点击右上角「新增玩家」开始</p>
      </div>

      <!-- 玩家卡片网格 -->
      <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div
          v-for="p in players"
          :key="p.id"
          class="flex items-start gap-3 p-3 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg"
        >
          <div class="flex-1 min-w-0">
            <div class="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{{ p.nickname }}</div>
            <div v-if="p.notes" class="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">{{ p.notes }}</div>
          </div>
          <div class="flex items-center gap-0.5 shrink-0">
            <button
              v-if="!isInRoster(p.id)"
              type="button"
              @click="addToRoster(p)"
              title="加入名单"
              class="p-1.5 rounded-md text-gray-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
            >
              <UserPlus class="w-4 h-4" />
            </button>
            <span
              v-else
              class="px-2 py-1 text-[10px] font-medium rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400"
            >已在名单</span>
            <button
              type="button"
              @click="openEditPlayerDialog(p)"
              title="编辑"
              class="p-1.5 rounded-md text-gray-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
            >
              <Pencil class="w-4 h-4" />
            </button>
            <button
              type="button"
              @click="handleDeletePlayer(p)"
              title="删除"
              class="p-1.5 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
            >
              <Trash2 class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 本次名单 + 计算配置 并排 -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- 本次名单 -->
      <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">本次名单</h3>
            <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {{ roster.length }} 人参与
              <span v-if="buyer"> · 买家：{{ buyer.nickname }}</span>
              <span v-else-if="roster.length >= 2" class="text-red-500"> · 请指定买家</span>
            </p>
          </div>
          <button
            v-if="roster.length > 0"
            type="button"
            @click="roster = []; buyerId = null"
            class="text-xs text-gray-500 hover:text-red-500 transition-colors"
          >清空</button>
        </div>

        <div v-if="roster.length === 0" class="text-center py-8">
          <p class="text-gray-500 dark:text-gray-400 text-sm">从玩家库加入成员以开始计算</p>
        </div>

        <div v-else class="space-y-2">
          <div
            v-for="p in roster"
            :key="p.id"
            class="flex items-center gap-3 p-2.5 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg"
            :class="buyerId === p.id ? 'ring-2 ring-blue-500/40' : ''"
          >
            <input
              type="radio"
              :checked="buyerId === p.id"
              @change="setBuyer(p.id)"
              class="w-4 h-4 accent-blue-500"
              :aria-label="`设为买家 ${p.nickname}`"
            />
            <div class="flex-1 min-w-0">
              <div class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate flex items-center gap-1.5">
                {{ p.nickname }}
                <Crown v-if="buyerId === p.id" class="w-3.5 h-3.5 text-amber-500" />
              </div>
              <div v-if="p.notes" class="text-xs text-gray-500 dark:text-gray-400 truncate">{{ p.notes }}</div>
            </div>
            <button
              type="button"
              @click="removeFromRoster(p.id)"
              title="移除"
              class="p-1 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
            >
              <UserMinus class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- 计算配置 -->
      <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
        <h3 class="text-base font-bold text-gray-900 dark:text-gray-100 mb-4">计算配置</h3>
        <div class="space-y-5">
          <!-- 拍卖价 P -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">拍卖价（万金币）</label>
            <input
              type="number"
              v-model.number="config.auctionPrice"
              class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
            <div class="flex gap-2 mt-2">
              <button
                type="button"
                @click="config.auctionPrice = 100"
                :class="config.auctionPrice === 100
                  ? 'bg-sakura-deep text-white'
                  : 'bg-sakura-light/30 text-sakura-deep hover:bg-sakura-light/50'"
                class="px-2.5 py-1 text-xs rounded-md transition-colors"
              >100w</button>
              <button
                type="button"
                @click="config.auctionPrice = 500"
                :class="config.auctionPrice === 500
                  ? 'bg-sakura-deep text-white'
                  : 'bg-sakura-light/30 text-sakura-deep hover:bg-sakura-light/50'"
                class="px-2.5 py-1 text-xs rounded-md transition-colors"
              >500w</button>
            </div>
          </div>

          <!-- 手续费率 F -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              手续费率
              <span class="ml-1 text-gray-500 dark:text-gray-400 font-normal">{{ (config.feeRate * 100).toFixed(0) }}%</span>
            </label>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              v-model.number="config.feeRate"
              class="w-full accent-blue-500"
            />
          </div>

          <!-- 模式 -->
          <div>
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">模式</label>
            <div class="flex gap-2">
              <button
                type="button"
                @click="config.mode = 'self'"
                :class="config.mode === 'self'
                  ? 'flex-1 px-4 py-2 text-sm font-medium rounded-lg bg-blue-500 text-white shadow-sm'
                  : 'flex-1 px-4 py-2 text-sm font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20 transition-colors'"
              >自购</button>
              <button
                type="button"
                @click="config.mode = 'profit'"
                :class="config.mode === 'profit'
                  ? 'flex-1 px-4 py-2 text-sm font-medium rounded-lg bg-blue-500 text-white shadow-sm'
                  : 'flex-1 px-4 py-2 text-sm font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20 transition-colors'"
              >收益</button>
            </div>
          </div>

          <!-- 抽佣比例 C (仅自购) -->
          <div v-if="config.mode === 'self'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
              抽佣比例
              <span class="ml-1 text-gray-500 dark:text-gray-400 font-normal">{{ (config.commissionRate * 100).toFixed(0) }}%</span>
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              v-model.number="config.commissionRate"
              class="w-full accent-blue-500"
            />
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">非买家留下比例，0%=全额归还买家</p>
          </div>

          <!-- 物品市值 V (仅收益) -->
          <div v-if="config.mode === 'profit'">
            <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">物品市值（万金币）</label>
            <input
              type="number"
              v-model.number="config.marketValue"
              class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- 结果区 -->
    <div
      v-if="!isValid"
      class="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 text-center text-red-600 dark:text-red-400"
    >
      <template v-if="roster.length < 2">
        本次名单至少需要 2 人（当前 {{ roster.length }} 人）
      </template>
      <template v-else-if="!buyerId">
        请从本次名单中指定一位买家
      </template>
      <template v-else>
        参数不合法，请检查输入
      </template>
    </div>

    <template v-else-if="result">
      <!-- 汇总卡片 -->
      <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
        <div class="grid grid-cols-2 gap-6">
          <div>
            <div class="text-sm text-gray-500 dark:text-gray-400">
              {{ config.mode === 'self' ? '买家净支出' : '买家净收益' }}
            </div>
            <div class="mt-1 flex items-baseline gap-1">
              <span
                class="text-3xl font-bold"
                :class="config.mode === 'self' ? 'text-red-600' : 'text-emerald-600 dark:text-emerald-400'"
              >{{ fmt(result.buyerNet) }}</span>
              <span class="text-sm text-gray-500 dark:text-gray-400">万金币</span>
            </div>
          </div>
          <div>
            <div class="text-sm text-gray-500 dark:text-gray-400">
              {{ config.mode === 'self' ? '非买家留下' : '非买家总收入' }}
            </div>
            <div class="mt-1 flex items-baseline gap-1">
              <span class="text-3xl font-bold text-emerald-600 dark:text-emerald-400">{{ fmt(result.nonBuyerGain) }}</span>
              <span class="text-sm text-gray-500 dark:text-gray-400">万金币</span>
            </div>
          </div>
        </div>
        <p class="mt-4 text-xs text-gray-500 dark:text-gray-400">
          <template v-if="config.mode === 'self'">
            买家「{{ buyer?.nickname }}」拍下物品自用，按抽佣比例 {{ (config.commissionRate * 100).toFixed(0) }}% 把非买家份额归还
          </template>
          <template v-else>
            买家「{{ buyer?.nickname }}」拍下转售，物品市值 {{ config.marketValue }}w，利润 (V−P) 平分给所有 {{ roster.length }} 人
          </template>
        </p>
      </div>

      <!-- 公式明细（可折叠） -->
      <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
        <button
          type="button"
          @click="showFormula = !showFormula"
          class="flex items-center gap-2 w-full text-left"
        >
          <component
            :is="showFormula ? ChevronDown : ChevronRight"
            class="w-4 h-4 text-gray-500 dark:text-gray-400"
          />
          <span class="text-sm font-medium text-gray-700 dark:text-gray-300">公式明细</span>
        </button>
        <dl v-show="showFormula" class="mt-4 space-y-2 text-sm">
          <div class="flex justify-between">
            <dt class="text-gray-600 dark:text-gray-400">拍卖价</dt>
            <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(config.auctionPrice) }} 万</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-gray-600 dark:text-gray-400">手续费（买家承担）</dt>
            <dd class="font-mono text-red-600 dark:text-red-400">−{{ fmt(result.fee) }} 万</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-gray-600 dark:text-gray-400">池子（扣手续费后）</dt>
            <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(result.pool) }} 万</dd>
          </div>
          <div class="flex justify-between">
            <dt class="text-gray-600 dark:text-gray-400">每人池子份额</dt>
            <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(result.share) }} 万</dd>
          </div>
          <template v-if="config.mode === 'self'">
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">非买家归还买家</dt>
              <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(result.returnAmount ?? 0) }} 万</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">非买家留下</dt>
              <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(result.keep ?? 0) }} 万</dd>
            </div>
            <div class="flex justify-between border-t border-white/30 dark:border-white/5 pt-2 mt-2">
              <dt class="text-gray-700 dark:text-gray-300 font-medium">买家净支出</dt>
              <dd class="font-mono text-red-600 dark:text-red-400">{{ fmt(result.buyerNet) }} 万</dd>
            </div>
          </template>
          <template v-else>
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">利润（V − P）</dt>
              <dd class="font-mono text-emerald-600 dark:text-emerald-400">+{{ fmt(result.profit ?? 0) }} 万</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">每人利润份额</dt>
              <dd class="font-mono text-gray-900 dark:text-gray-100">{{ fmt(result.profitShare ?? 0) }} 万</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">非买家现金净收入</dt>
              <dd class="font-mono text-emerald-600 dark:text-emerald-400">+{{ fmt(result.nonBuyerGain) }} 万</dd>
            </div>
            <div class="flex justify-between border-t border-white/30 dark:border-white/5 pt-2 mt-2">
              <dt class="text-gray-700 dark:text-gray-300 font-medium">买家净收益（现金流）</dt>
              <dd class="font-mono text-emerald-600 dark:text-emerald-400">+{{ fmt(result.buyerNet) }} 万</dd>
            </div>
          </template>
        </dl>
      </div>

      <!-- 分摊表 -->
      <div class="bg-white/50 dark:bg-[#2c2c2e]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10">
        <div class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-4">分摊明细（玩家间现金转移）</div>
        <div class="overflow-x-auto">
          <table class="min-w-full">
            <thead class="bg-white/40 dark:bg-black/20">
              <tr>
                <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">玩家</th>
                <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">池子份额</th>
                <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                  {{ config.mode === 'self' ? '归还/应收' : '利润份额' }}
                </th>
                <th class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">现金转移</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, idx) in result.breakdown"
                :key="idx"
                :class="row.role.includes('买家') ? 'bg-amber-500/5' : ''"
              >
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">{{ row.role }}</td>
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">{{ fmt(row.poolShare) }} 万</td>
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">{{ fmt(row.returnOrProfitShare) }} 万</td>
                <td
                  class="px-4 py-3 text-sm font-mono"
                  :class="row.net > 0
                    ? 'text-emerald-600'
                    : row.net < 0
                      ? 'text-red-600'
                      : 'text-gray-900 dark:text-gray-100'"
                >{{ fmtSigned(row.net) }} 万</td>
              </tr>
              <!-- 手续费行（独立栏，算买家） -->
              <tr class="bg-red-500/5 border-t-2 border-red-500/20">
                <td class="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 font-medium">手续费（游戏收走）</td>
                <td class="px-4 py-3 text-sm text-gray-400">—</td>
                <td class="px-4 py-3 text-sm text-gray-400">—</td>
                <td class="px-4 py-3 text-sm font-mono text-red-600 dark:text-red-400">−{{ fmt(result.fee) }} 万</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="bg-white/60 dark:bg-black/30 border-t border-white/40 dark:border-white/10">
                <td class="px-4 py-3 text-sm font-medium text-gray-700 dark:text-gray-300" colspan="3">
                  {{ config.mode === 'self' ? '买家实际净支出' : '买家实际净收益' }}
                </td>
                <td
                  class="px-4 py-3 text-sm font-mono font-bold"
                  :class="config.mode === 'self' ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'"
                >
                  {{ config.mode === 'self' ? '−' : '+' }}{{ fmt(result.buyerNet) }} 万
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
          正数=应收，负数=应付；手续费由买家承担，已单独列出
        </p>
      </div>
    </template>

    <!-- PlayerDialog 弹窗 -->
    <PlayerDialog
      v-if="showPlayerDialog"
      :player="editingPlayer ?? undefined"
      @submit="handlePlayerDialogSubmit"
      @cancel="handlePlayerDialogCancel"
    />
  </div>
</template>
