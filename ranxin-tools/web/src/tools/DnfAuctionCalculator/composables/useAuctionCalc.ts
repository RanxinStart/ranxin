import { computed, type Ref } from 'vue'

/** DNF 玩家（与 usePlayers.ts 的 Player 接口一致） */
export interface Player {
  id: string
  nickname: string
  notes: string | null
  sort_order: number
}

/** 计算配置（拆出 playerCount，N 由 roster 长度派生） */
export interface AuctionConfig {
  auctionPrice: number     // 拍卖价 P（万金币），>0
  feeRate: number          // 手续费率 F，0~1
  mode: 'self' | 'profit'
  commissionRate: number   // 抽佣比例 C，0~1，仅自购
  marketValue: number      // 物品市值 V，仅收益，>V>P
}

/** 明细行 */
export interface BreakdownRow {
  role: string                 // 买家 = "昵称（买家）"；队友 = 昵称
  poolShare: number            // 竞拍奖励 = Pool / N
  returnOrProfitShare: number  // 还款金额（非买家给买家）
  net: number                  // 现金转移（买家 +，非买家 −）
  finalNet: number             // 最终净（含所有现金流，用于多轮汇总）
}

/** 计算结果 */
export interface AuctionResult {
  pool: number                 // 竞拍池 = P × (1−F)
  share: number                // 每人竞拍奖励 = Pool / N
  fee: number                  // 手续费 = P × F
  returnAmount?: number        // 自购：非买家还款金额
  keep?: number                // 自购：非买家留下（抽佣）
  profit?: number              // 收益：真实总收益 = V − Fee
  profitShare?: number         // 收益：每人净收益 = (V − Fee) / N
  buyerNet: number             // 买家最终净（自购为负=支出，收益为正=收益）
  nonBuyerGain: number         // 非买家最终净
  breakdown: BreakdownRow[]
}

/**
 * 自购模式计算（玩家间现金转移视角）
 * - Pool       = P × (1 − F)
 * - Fee        = P × F                  手续费，买家承担
 * - Share      = Pool / N
 * - Return     = Share × (1 − C)        非买家归还买家
 * - Keep       = Share × C              非买家留下
 * - BuyerCost  = P − (N−1)×Return − Share  买家实际净支出
 * - NonBuyerGain = Keep                 非买家账面收益
 *
 * breakdown.net（玩家间现金转移）：
 *   买家    = +(N−1) × Return    正数=应收
 *   非买家  = −Return            负数=应付
 */
export function calcSelfBuy(roster: Player[], buyerId: string, config: AuctionConfig): AuctionResult | null {
  const buyer = roster.find(p => p.id === buyerId)
  if (!buyer) return null

  const N = roster.length
  const P = config.auctionPrice
  const F = config.feeRate
  const C = config.commissionRate

  const pool = P * (1 - F)
  const fee = P * F
  const share = pool / N
  const returnAmount = share * (1 - C)
  const keep = share * C
  const buyerCost = P - (N - 1) * returnAmount - share
  const buyerTransfer = (N - 1) * returnAmount   // 买家应收

  // breakdown 第一行是买家，后续行是其他 roster 成员
  const breakdown: BreakdownRow[] = []
  breakdown.push({
    role: `${buyer.nickname}（买家）`,
    poolShare: share,
    returnOrProfitShare: 0,
    net: buyerTransfer,
    finalNet: -buyerCost,   // 买家最终净支出（取负数，与收益模式符号统一：正=赚，负=支出）
  })
  for (const p of roster) {
    if (p.id === buyerId) continue
    breakdown.push({
      role: p.nickname,
      poolShare: share,
      returnOrProfitShare: returnAmount,
      net: -returnAmount,
      finalNet: keep,        // 非买家最终净 = 留下的抽佣
    })
  }

  return { pool, share, fee, returnAmount, keep, buyerNet: -buyerCost, nonBuyerGain: keep, breakdown }
}

/**
 * 收益模式计算（买家负责买卖，大家一起承担手续费后算赚多少）
 *
 * 流程：
 *   1. 买家付 P 拍下，游戏收 Fee = P × F
 *   2. 竞拍池 Pool = P × (1 − F)，每人竞拍奖励 = Pool / N（包括买家）
 *   3. 买家把物品按市值 V 卖出
 *   4. 真实总收益 = V − Fee，每人应得 = (V − Fee) / N
 *   5. 非买家拿了竞拍奖励但应得只有 (V−Fee)/N，需还差额给买家
 *
 * 例：P=500, V=100, F=10%, N=3
 *   Fee = 50, Pool = 450, 每人竞拍奖励 = 150
 *   每人应得 = (100−50)/3 = 16.67
 *   非买家还款 = 150 − 16.67 = 133.33
 *   买家现金转移 = +266.67（收两人还款）
 *   非买家现金转移 = −133.33（还钱）
 *   每人最终净 = +16.67
 *
 * breakdown：
 *   poolShare（竞拍奖励）= Pool / N
 *   returnOrProfitShare（还款）= Pool/N − (V−Fee)/N
 *   net（现金转移）：买家 = +(N−1) × 还款，非买家 = −还款
 *   finalNet（最终净）：所有人 = (V − Fee) / N
 */
export function calcProfit(roster: Player[], buyerId: string, config: AuctionConfig): AuctionResult | null {
  const buyer = roster.find(p => p.id === buyerId)
  if (!buyer) return null

  const N = roster.length
  const P = config.auctionPrice
  const F = config.feeRate
  const V = config.marketValue

  const fee = P * F
  const pool = P * (1 - F)
  const auctionReward = pool / N              // 每人竞拍奖励
  const realProfit = V - fee                  // 真实总收益（卖物品 - 手续费）
  const netPerPlayer = realProfit / N         // 每人应得净收益
  const refund = auctionReward - netPerPlayer // 非买家需还给买家的差额

  const buyerTransfer = (N - 1) * refund      // 买家现金转移（应收）
  const nonBuyerTransfer = -refund            // 非买家现金转移（应付）

  const breakdown: BreakdownRow[] = []
  breakdown.push({
    role: `${buyer.nickname}（买家）`,
    poolShare: auctionReward,
    returnOrProfitShare: refund,
    net: buyerTransfer,
    finalNet: netPerPlayer,
  })
  for (const p of roster) {
    if (p.id === buyerId) continue
    breakdown.push({
      role: p.nickname,
      poolShare: auctionReward,
      returnOrProfitShare: refund,
      net: nonBuyerTransfer,
      finalNet: netPerPlayer,
    })
  }

  return {
    pool,
    share: auctionReward,
    fee,
    profit: realProfit,
    profitShare: netPerPlayer,
    buyerNet: netPerPlayer,
    nonBuyerGain: netPerPlayer,
    breakdown,
  }
}

/**
 * 竞拍收益计算 Composable
 * 输入校验通过时返回对应模式的计算结果，否则 result 为 null
 */
export function useAuctionCalc(
  roster: Ref<Player[]>,
  buyerId: Ref<string | null>,
  config: Ref<AuctionConfig>,
) {
  const isValid = computed(() => {
    // 1. roster 长度 >= 2
    if (roster.value.length < 2) return false
    // 2. buyerId 非 null 且在 roster 中
    if (!buyerId.value) return false
    if (!roster.value.some(p => p.id === buyerId.value)) return false

    const { auctionPrice: P, feeRate: F, commissionRate: C, mode, marketValue: V } = config.value
    // 3. P > 0
    if (!(P > 0)) return false
    // 4. F 在 [0, 0.5]
    if (!(F >= 0 && F <= 0.5)) return false
    // 5. C 在 [0, 1]
    if (!(C >= 0 && C <= 1)) return false
    // 6. 收益模式：V > 0（物品价值，用于分红；与 P 独立）
    if (mode === 'profit' && !(V > 0)) return false

    return true
  })

  const result = computed<AuctionResult | null>(() => {
    if (!isValid.value) return null
    const fn = config.value.mode === 'self' ? calcSelfBuy : calcProfit
    return fn(roster.value, buyerId.value!, config.value)
  })

  return { isValid, result }
}
