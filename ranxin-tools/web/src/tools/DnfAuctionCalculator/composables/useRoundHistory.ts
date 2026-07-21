import { ref, computed } from 'vue'
import type { BreakdownRow } from './useAuctionCalc'

/** 单轮记录快照（保留推导结果用于回看） */
export interface RoundRecord {
  id: string
  roundNo: number
  mode: 'self' | 'profit'
  buyerId: string
  buyerNickname: string
  auctionPrice: number
  feeRate: number
  commissionRate: number
  marketValue: number
  fee: number
  buyerNet: number
  nonBuyerGain: number
  breakdown: BreakdownRow[]
  createdAt: number
}

/** 玩家汇总行 */
export interface PlayerSummaryRow {
  playerId: string
  nickname: string
  /** 最终净累计（正=赚，负=支出），含所有现金流 */
  netTotal: number
  /** 担任买家次数 */
  buyerCount: number
}

/** 多轮累计分摊行（按玩家聚合） */
export interface AccumulatedBreakdownRow {
  nickname: string
  /** 累计竞拍奖励 */
  totalPoolShare: number
  /** 累计还款（非买家给买家） */
  totalReturnOrProfitShare: number
  /** 累计现金转移（正=应收，负=应付） */
  totalNet: number
  /** 累计最终净（正=赚，负=支出） */
  totalFinalNet: number
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

/**
 * 多轮历史管理 Composable
 * - 本地状态（不接 API），刷新页面会丢失
 * - confirmRound：直接追加，不弹二次确认
 * - removeRound：按 id 移除某轮，并重新编号
 * - clearAll：清空所有轮次
 */
export function useRoundHistory() {
  const rounds = ref<RoundRecord[]>([])

  const totalRounds = computed(() => rounds.value.length)

  /** 按玩家聚合的汇总（最终净累计 + 担任买家次数） */
  const playerSummary = computed<PlayerSummaryRow[]>(() => {
    const map = new Map<string, PlayerSummaryRow>()
    for (const r of rounds.value) {
      for (const row of r.breakdown) {
        // role 字段格式："昵称" 或 "昵称（买家）"
        const isBuyer = row.role.includes('（买家）')
        const nickname = isBuyer ? row.role.replace('（买家）', '') : row.role
        const key = nickname
        if (!map.has(key)) {
          map.set(key, { playerId: key, nickname, netTotal: 0, buyerCount: 0 })
        }
        const entry = map.get(key)!
        entry.netTotal += row.finalNet   // 用最终净累加（统一语义：正=赚，负=支出）
        if (isBuyer) entry.buyerCount += 1
      }
    }
    return Array.from(map.values())
  })

  /** 多轮累计分摊明细（按玩家聚合，用于"分摊明细"卡片展示） */
  const accumulatedBreakdown = computed<AccumulatedBreakdownRow[]>(() => {
    const map = new Map<string, AccumulatedBreakdownRow>()
    for (const r of rounds.value) {
      for (const row of r.breakdown) {
        const isBuyer = row.role.includes('（买家）')
        const nickname = isBuyer ? row.role.replace('（买家）', '') : row.role
        const key = nickname
        if (!map.has(key)) {
          map.set(key, {
            nickname,
            totalPoolShare: 0,
            totalReturnOrProfitShare: 0,
            totalNet: 0,
            totalFinalNet: 0,
          })
        }
        const entry = map.get(key)!
        entry.totalPoolShare += row.poolShare
        entry.totalReturnOrProfitShare += row.returnOrProfitShare
        entry.totalNet += row.net
        entry.totalFinalNet += row.finalNet
      }
    }
    return Array.from(map.values())
  })

  /** 手续费总和（游戏收走，全部由各轮买家承担） */
  const totalFee = computed(() => rounds.value.reduce((s, r) => s + r.fee, 0))

  /**
   * 确认本轮：直接追加，无二次确认
   * @param payload 本轮计算结果 + 配置快照
   * @returns 新追加的 RoundRecord
   */
  function confirmRound(payload: Omit<RoundRecord, 'id' | 'roundNo' | 'createdAt'>): RoundRecord {
    const roundNo = rounds.value.length + 1
    const record: RoundRecord = {
      ...payload,
      id: uid(),
      roundNo,
      createdAt: Date.now(),
    }
    rounds.value.push(record)
    return record
  }

  /** 移除某轮（按 id），后续轮次重新编号 */
  function removeRound(id: string) {
    rounds.value = rounds.value
      .filter(r => r.id !== id)
      .map((r, idx) => ({ ...r, roundNo: idx + 1 }))
  }

  /** 清空所有轮次 */
  function clearAll() {
    rounds.value = []
  }

  return {
    rounds,
    totalRounds,
    playerSummary,
    accumulatedBreakdown,
    totalFee,
    confirmRound,
    removeRound,
    clearAll,
  }
}
