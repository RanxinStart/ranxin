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

/** 明细行（不变） */
export interface BreakdownRow {
  role: string             // 自购/收益：买家 = "昵称（买家）"；队友 = 昵称
  poolShare: number
  returnOrProfitShare: number
  net: number
}

/** 计算结果（不变，保留所有可选字段） */
export interface AuctionResult {
  pool: number
  share: number
  fee: number                  // 手续费 = P × F（独立栏，买家承担）
  returnAmount?: number
  keep?: number
  profit?: number
  profitShare?: number
  buyerNet: number
  nonBuyerGain: number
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
  const nonBuyerGain = keep
  const buyerTransfer = (N - 1) * returnAmount   // 买家应收

  // breakdown 第一行是买家，后续行是其他 roster 成员
  const breakdown: BreakdownRow[] = []
  breakdown.push({
    role: `${buyer.nickname}（买家）`,
    poolShare: share,
    returnOrProfitShare: 0,
    net: buyerTransfer,
  })
  for (const p of roster) {
    if (p.id === buyerId) continue
    breakdown.push({
      role: p.nickname,
      poolShare: share,
      returnOrProfitShare: returnAmount,
      net: -returnAmount,
    })
  }

  return { pool, share, fee, returnAmount, keep, buyerNet: buyerCost, nonBuyerGain, breakdown }
}

/**
 * 收益模式计算（玩家间现金转移视角，实际现金流）
 * 注意：收益模式下抽佣比例固定按 0% 处理（非买家把池子份额归还买家）
 * - Pool         = P × (1 − F)
 * - Fee          = P × F                  手续费，买家承担
 * - Share        = Pool / N
 * - Profit       = V − P
 * - ProfitShare  = Profit / N
 * - BuyerNet     = ProfitShare + (N−1) × Share           买家实际净收益（现金流）
 * - NonBuyerGain = ProfitShare − Share                   非买家实际现金净收入
 *
 * 推导 BuyerNet：
 *   买家付 P 拍下，转售得 V，从非买家收 (N−1)×Share（归还），给非买家 (N−1)×ProfitShare（利润）
 *   = −P + V + (N−1)×Share − (N−1)×ProfitShare
 *   = Profit + (N−1)×Share − (N−1)×ProfitShare
 *   = N×ProfitShare + (N−1)×Share − (N−1)×ProfitShare
 *   = ProfitShare + (N−1)×Share
 *
 * breakdown.net（玩家间现金转移）：
 *   买家    = (N−1) × Share − (N−1) × ProfitShare = (N−1) × (Share − ProfitShare)   通常为负
 *   非买家  = ProfitShare − Share                                                 通常为正
 */
export function calcProfit(roster: Player[], buyerId: string, config: AuctionConfig): AuctionResult | null {
  const buyer = roster.find(p => p.id === buyerId)
  if (!buyer) return null

  const N = roster.length
  const P = config.auctionPrice
  const F = config.feeRate
  const V = config.marketValue

  const pool = P * (1 - F)
  const fee = P * F
  const share = pool / N
  const profit = V - P
  const profitShare = profit / N
  const buyerNet = profitShare + (N - 1) * share
  const nonBuyerGain = profitShare - share
  const buyerTransfer = (N - 1) * (share - profitShare)   // 买家净转移（通常为负=付钱）

  const breakdown: BreakdownRow[] = []
  breakdown.push({
    role: `${buyer.nickname}（买家）`,
    poolShare: share,
    returnOrProfitShare: profitShare,
    net: buyerTransfer,
  })
  for (const p of roster) {
    if (p.id === buyerId) continue
    breakdown.push({
      role: p.nickname,
      poolShare: share,
      returnOrProfitShare: profitShare,
      net: profitShare - share,
    })
  }

  return { pool, share, fee, profit, profitShare, buyerNet, nonBuyerGain, breakdown }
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
    // 6. 收益模式：V > P
    if (mode === 'profit' && !(V > P)) return false

    return true
  })

  const result = computed<AuctionResult | null>(() => {
    if (!isValid.value) return null
    const fn = config.value.mode === 'self' ? calcSelfBuy : calcProfit
    return fn(roster.value, buyerId.value!, config.value)
  })

  return { isValid, result }
}
