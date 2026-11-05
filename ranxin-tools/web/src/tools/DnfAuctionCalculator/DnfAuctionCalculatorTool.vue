<script setup lang="ts">
import {
  ArrowRightLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Crown,
  History,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  UserMinus,
} from "@lucide/vue";
import { computed, onMounted, ref } from "vue";
import { useConfirm } from "@/composables/useConfirm";
import { useElementScreenshot } from "@/composables/useElementScreenshot";
import { useToast } from "@/composables/useToast";
import PlayerDialog from "./components/PlayerDialog.vue";
import { type AuctionConfig, useAuctionCalc } from "./composables/useAuctionCalc";
import { type Player, usePlayers } from "./composables/usePlayers";
import { useRoundHistory } from "./composables/useRoundHistory";

// 计算配置默认值
const defaultConfig: AuctionConfig = {
  auctionPrice: 100,
  feeRate: 0.1,
  mode: "self",
  commissionRate: 0.0,
  marketValue: 500,
};

const config = ref<AuctionConfig>({ ...defaultConfig });
const roster = ref<Player[]>([]);
const buyerId = ref<string | null>(null);

const { isValid, result } = useAuctionCalc(roster, buyerId, config);
const { players, loading: playersLoading, refresh, create, update, remove } = usePlayers();

const showFormula = ref<boolean>(true);
// 编辑中的玩家（用于 PlayerDialog 预填）
const editingPlayer = ref<Player | null>(null);
// 是否显示 PlayerDialog（新增/编辑共用）
const showPlayerDialog = ref<boolean>(false);

// 当前买家对象（用于汇总卡片显示昵称）
const buyer = computed<Player | null>(() => {
  if (!buyerId.value) return null;
  return roster.value.find((p) => p.id === buyerId.value) ?? null;
});

// ============ 多轮历史 ============
const {
  rounds,
  totalRounds,
  playerSummary,
  accumulatedBreakdown,
  settlement,
  totalFee,
  confirmRound,
  removeRound,
  clearAll,
} = useRoundHistory();

const { isExporting, captureElements } = useElementScreenshot();
const breakdownCardRef = ref<HTMLElement | null>(null);
const settlementCardRef = ref<HTMLElement | null>(null);
const roundsTableRef = ref<HTMLElement | null>(null);

async function exportScreenshot() {
  const els = [breakdownCardRef.value, settlementCardRef.value, roundsTableRef.value].filter(
    (e): e is HTMLElement => !!e,
  );
  if (els.length === 0) return;
  await captureElements(els, { filename: `竞拍结算-${Date.now()}.png`, copyToClipboard: true });
}

const toast = useToast();

// 展开的轮次 id 集合
const expandedRoundIds = ref<Set<string>>(new Set());

onMounted(async () => {
  await refresh();
});

// 确认本轮：直接追加到历史，无二次确认，toast 提示
function handleConfirmRound() {
  if (!result.value || !buyer.value) return;
  const r = result.value;
  const record = confirmRound({
    mode: config.value.mode,
    buyerId: buyer.value.id,
    buyerNickname: buyer.value.nickname,
    auctionPrice: config.value.auctionPrice,
    feeRate: config.value.feeRate,
    commissionRate: config.value.commissionRate,
    marketValue: config.value.marketValue,
    fee: r.fee,
    buyerNet: r.buyerNet,
    nonBuyerGain: r.nonBuyerGain,
    breakdown: r.breakdown.map((b) => ({ ...b })),
  });
  // 自动展开新追加的这一轮
  expandedRoundIds.value.add(record.id);
  toast.success(
    `第 ${record.roundNo} 轮已确认（${record.mode === "self" ? "自购" : "收益"} · ${record.buyerNickname}）`,
  );
}

function toggleRoundExpand(id: string) {
  if (expandedRoundIds.value.has(id)) {
    expandedRoundIds.value.delete(id);
  } else {
    expandedRoundIds.value.add(id);
  }
}

function isRoundExpanded(id: string): boolean {
  return expandedRoundIds.value.has(id);
}

async function handleClearAllRounds() {
  const ok = await useConfirm({
    title: "清空所有轮次",
    message: `确定要清空全部 ${totalRounds.value} 轮记录吗？此操作不可撤销。`,
    confirmText: "清空",
    variant: "danger",
  });
  if (!ok) return;
  clearAll();
  expandedRoundIds.value.clear();
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const ss = String(d.getSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

// ============ 玩家库操作 ============

async function openCreatePlayerDialog() {
  editingPlayer.value = null;
  showPlayerDialog.value = true;
}

async function openEditPlayerDialog(player: Player) {
  editingPlayer.value = player;
  showPlayerDialog.value = true;
}

async function handlePlayerDialogSubmit(payload: { nickname: string; notes: string | null }) {
  if (editingPlayer.value) {
    // 编辑模式
    const updated = await update(editingPlayer.value.id, {
      nickname: payload.nickname,
      notes: payload.notes,
    });
    // 如果该玩家在 roster 中，同步更新 roster 里的引用
    if (updated) {
      roster.value = roster.value.map((p) =>
        p.id === updated.id ? { ...p, nickname: updated.nickname, notes: updated.notes } : p,
      );
    }
  } else {
    // 新增模式
    await create({ nickname: payload.nickname, notes: payload.notes ?? undefined });
  }
  showPlayerDialog.value = false;
  editingPlayer.value = null;
}

function handlePlayerDialogCancel() {
  showPlayerDialog.value = false;
  editingPlayer.value = null;
}

async function handleDeletePlayer(player: Player) {
  const ok = await useConfirm({
    title: "删除玩家",
    message: `确定要删除玩家「${player.nickname}」吗？该操作不可撤销。`,
    confirmText: "删除",
    variant: "danger",
  });
  if (!ok) return;
  const success = await remove(player.id);
  if (success) {
    // 同步从 roster 中移除
    removeFromRoster(player.id);
  }
}

// ============ 名单操作 ============

function addToRoster(player: Player) {
  if (roster.value.some((p) => p.id === player.id)) return;
  roster.value.push(player);
}

function removeFromRoster(playerId: string) {
  roster.value = roster.value.filter((p) => p.id !== playerId);
  if (buyerId.value === playerId) {
    buyerId.value = null;
  }
}

function setBuyer(playerId: string) {
  buyerId.value = playerId;
}

function isInRoster(playerId: string): boolean {
  return roster.value.some((p) => p.id === playerId);
}

// ============ 重置 ============

function resetDefaults() {
  config.value = { ...defaultConfig };
  roster.value = [];
  buyerId.value = null;
  clearAll(); // 清空所有轮次记录
  toast.info("已重置配置和轮次记录");
}

// ============ 数字格式化 ============

function fmt(n: number): string {
  // 保留 2 位小数，去掉尾随 0
  const s = n.toFixed(2);
  return s.replace(/\.?0+$/, "") || "0";
}
function fmtSigned(n: number): string {
  if (n > 0) return `+${fmt(n)}`;
  if (n < 0) return `-${fmt(Math.abs(n))}`;
  return "0";
}
</script>

<template>
  <div class="space-y-6">
    <!-- 顶部操作按钮：通过 Teleport 放到 ToolWrapper 标题同一行 -->
    <Teleport to="#tool-header-actions">
      <div class="flex items-center gap-2">
        <button
          type="button"
          :disabled="isExporting || totalRounds === 0"
          @click="exportScreenshot"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-medium rounded-lg hover:bg-emerald-500/20 dark:hover:bg-emerald-500/30 transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Camera class="w-4 h-4" />
          {{ isExporting ? "处理中..." : "复制图片" }}
        </button>
        <button
          type="button"
          @click="resetDefaults"
          class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-lg hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm"
        >
          <RotateCcw class="w-4 h-4" />
          重置
        </button>
      </div>
    </Teleport>

    <!-- 顶部三栏：玩家库 / 本次名单 / 计算配置 -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- 玩家库面板 -->
      <div
        class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
      >
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">玩家库</h3>
            <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">点击卡片加入/移出名单</p>
          </div>
          <button
            type="button"
            @click="openCreatePlayerDialog"
            class="flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-500/10 dark:bg-blue-500/20 text-blue-600 dark:text-blue-400 font-medium rounded-lg hover:bg-blue-500/20 dark:hover:bg-blue-500/30 transition-all text-sm"
          >
            <Plus class="w-4 h-4" />
          </button>
        </div>

        <!-- 加载中 -->
        <div
          v-if="playersLoading"
          class="text-center py-8 text-gray-500 dark:text-gray-400 text-sm"
        >
          加载中...
        </div>

        <!-- 空状态 -->
        <div v-else-if="players.length === 0" class="text-center py-8">
          <p class="text-gray-500 dark:text-gray-400 text-sm">还没有玩家，点击右上角「+」新增</p>
        </div>

        <!-- 玩家卡片列表 -->
        <div v-else class="space-y-2 max-h-[420px] overflow-y-auto p-1 -m-1">
          <div
            v-for="p in players"
            :key="p.id"
            :class="
              isInRoster(p.id)
                ? 'ring-2 ring-blue-500/40 bg-blue-500/5'
                : 'bg-white/60 dark:bg-black/20 hover:bg-blue-500/5 hover:border-blue-500/30 cursor-pointer'
            "
            class="flex items-center gap-3 p-2.5 border border-white/50 dark:border-white/10 rounded-lg transition-all"
          >
            <button
              type="button"
              class="flex-1 min-w-0 text-left"
              @click="isInRoster(p.id) ? removeFromRoster(p.id) : addToRoster(p)"
            >
              <div class="text-sm font-bold text-gray-900 dark:text-gray-100 truncate">
                {{ p.nickname }}
              </div>
              <div
                v-if="p.notes"
                class="text-xs text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-1"
              >
                {{ p.notes }}
              </div>
            </button>
            <div class="flex items-center gap-1 shrink-0">
              <span
                v-if="isInRoster(p.id)"
                class="px-1.5 py-0.5 text-[10px] font-medium rounded bg-blue-500/10 text-blue-600 dark:text-blue-400"
                >已加入</span
              >
              <button
                type="button"
                @click.stop="openEditPlayerDialog(p)"
                title="编辑"
                class="p-1.5 rounded-md text-gray-400 hover:text-blue-500 hover:bg-blue-500/10 transition-colors"
              >
                <Pencil class="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                @click.stop="handleDeletePlayer(p)"
                title="删除"
                class="p-1.5 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 本次名单 -->
      <div
        class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
      >
        <div class="flex items-center justify-between mb-4">
          <div>
            <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">本次名单</h3>
            <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {{ roster.length }} 人 · 点击成员设为买家
              <span v-if="buyer" class="text-blue-500"> · 买家：{{ buyer.nickname }}</span>
              <span v-else-if="roster.length >= 2" class="text-red-500"> · 请指定买家</span>
            </p>
          </div>
          <button
            v-if="roster.length > 0"
            type="button"
            @click="
              roster = [];
              buyerId = null;
            "
            class="text-xs text-gray-500 hover:text-red-500 transition-colors"
          >
            清空
          </button>
        </div>

        <div v-if="roster.length === 0" class="text-center py-8">
          <p class="text-gray-500 dark:text-gray-400 text-sm">从左侧玩家库点击加入</p>
        </div>

        <div v-else class="space-y-2 max-h-[420px] overflow-y-auto p-1 -m-1">
          <div
            v-for="p in roster"
            :key="p.id"
            class="flex items-center gap-3 p-2.5 bg-white/60 dark:bg-black/20 border rounded-lg cursor-pointer transition-all"
            :class="
              buyerId === p.id
                ? 'ring-2 ring-blue-500/40 border-blue-500/30 bg-blue-500/5'
                : 'border-white/50 dark:border-white/10 hover:bg-blue-500/5 hover:border-blue-500/30'
            "
          >
            <button
              type="button"
              class="flex flex-1 items-center gap-3 min-w-0 text-left"
              @click="setBuyer(p.id)"
            >
              <div
                class="w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all"
                :class="
                  buyerId === p.id
                    ? 'border-blue-500 bg-blue-500'
                    : 'border-gray-300 dark:border-gray-600'
                "
              >
                <div v-if="buyerId === p.id" class="w-2 h-2 rounded-full bg-white"></div>
              </div>
              <div class="flex-1 min-w-0">
                <div
                  class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate flex items-center gap-1.5"
                >
                  {{ p.nickname }}
                  <Crown v-if="buyerId === p.id" class="w-3.5 h-3.5 text-amber-500" />
                </div>
                <div v-if="p.notes" class="text-xs text-gray-500 dark:text-gray-400 truncate">
                  {{ p.notes }}
                </div>
              </div>
            </button>
            <button
              type="button"
              @click.stop="removeFromRoster(p.id)"
              title="移除"
              class="p-1.5 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
            >
              <UserMinus class="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <!-- 计算配置（含确认本轮按钮） -->
      <div
        class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10 flex flex-col"
      >
        <h3 class="text-base font-bold text-gray-900 dark:text-gray-100 mb-4">计算配置</h3>
        <div class="space-y-4 flex-1">
          <!-- 拍卖价 P -->
          <div>
            <label
              for="auction-price"
              class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >拍卖价（万金币）</label
            >
            <input
              id="auction-price"
              type="number"
              v-model.number="config.auctionPrice"
              class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
            <div class="flex gap-2 mt-2">
              <button
                type="button"
                @click="config.auctionPrice = 100"
                :class="
                  config.auctionPrice === 100
                    ? 'bg-sakura-deep text-white'
                    : 'bg-sakura-light/30 text-sakura-deep hover:bg-sakura-light/50'
                "
                class="px-2.5 py-1 text-xs rounded-md transition-colors"
              >
                100万
              </button>
              <button
                type="button"
                @click="config.auctionPrice = 500"
                :class="
                  config.auctionPrice === 500
                    ? 'bg-sakura-deep text-white'
                    : 'bg-sakura-light/30 text-sakura-deep hover:bg-sakura-light/50'
                "
                class="px-2.5 py-1 text-xs rounded-md transition-colors"
              >
                500万
              </button>
            </div>
          </div>

          <!-- 手续费率 F -->
          <div>
            <label
              for="fee-rate"
              class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              手续费率
              <span class="ml-1 text-gray-500 dark:text-gray-400 font-normal"
                >{{ (config.feeRate * 100).toFixed(0) }}%</span
              >
            </label>
            <input
              id="fee-rate"
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              v-model.number="config.feeRate"
              class="w-full accent-blue-500"
            >
          </div>

          <!-- 模式 -->
          <div>
            <div class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
              模式
            </div>
            <div class="flex gap-2">
              <button
                type="button"
                @click="config.mode = 'self'"
                :class="
                  config.mode === 'self'
                    ? 'flex-1 px-3 py-2 text-sm font-medium rounded-lg bg-blue-500 text-white shadow-sm'
                    : 'flex-1 px-3 py-2 text-sm font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20 transition-colors'
                "
              >
                自购
              </button>
              <button
                type="button"
                @click="config.mode = 'profit'"
                :class="
                  config.mode === 'profit'
                    ? 'flex-1 px-3 py-2 text-sm font-medium rounded-lg bg-blue-500 text-white shadow-sm'
                    : 'flex-1 px-3 py-2 text-sm font-medium rounded-lg text-gray-600 dark:text-gray-300 hover:bg-white/40 dark:hover:bg-black/20 transition-colors'
                "
              >
                收益
              </button>
            </div>
          </div>

          <!-- 抽佣比例 C (仅自购) -->
          <div v-if="config.mode === 'self'">
            <label
              for="commission-rate"
              class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
            >
              抽佣比例
              <span class="ml-1 text-gray-500 dark:text-gray-400 font-normal"
                >{{ (config.commissionRate * 100).toFixed(0) }}%</span
              >
            </label>
            <input
              id="commission-rate"
              type="range"
              min="0"
              max="1"
              step="0.01"
              v-model.number="config.commissionRate"
              class="w-full accent-blue-500"
            >
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              非买家留下比例，0%=全额归还买家
            </p>
          </div>

          <!-- 物品价值 V (仅收益，用于分红) -->
          <div v-if="config.mode === 'profit'">
            <label
              for="market-value"
              class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5"
              >物品价值（万金币）</label
            >
            <input
              id="market-value"
              type="number"
              v-model.number="config.marketValue"
              class="w-full px-3 py-2 bg-white/60 dark:bg-black/20 border border-white/50 dark:border-white/10 rounded-lg text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            >
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              物品卖出价值，扣手续费后大家一起赚
            </p>
          </div>
        </div>

        <!-- 确认本轮按钮（固定在配置卡片底部） -->
        <button
          type="button"
          @click="handleConfirmRound"
          :disabled="!isValid"
          :class="
            isValid
              ? 'bg-emerald-500 text-white hover:bg-emerald-600 shadow-sm'
              : 'bg-gray-300 dark:bg-gray-700 text-gray-500 cursor-not-allowed'
          "
          class="mt-5 w-full flex items-center justify-center gap-2 px-4 py-2.5 font-medium rounded-lg transition-all text-sm focus:outline-none"
        >
          <Check class="w-4 h-4" />
          确认本轮
        </button>
      </div>
    </div>

    <!-- 多轮累计分摊（单独一列） -->
    <div
      v-if="totalRounds > 0"
      ref="breakdownCardRef"
      class="bg-gradient-to-br from-emerald-500/5 to-blue-500/5 dark:from-emerald-500/10 dark:to-blue-500/10 backdrop-blur-lg rounded-2xl p-6 border-2 border-emerald-500/20"
    >
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <Layers class="w-4 h-4 text-emerald-500" />
          <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">多轮累计分摊</h3>
          <span class="text-xs text-gray-500 dark:text-gray-400">共 {{ totalRounds }} 轮</span>
        </div>
      </div>
      <div class="overflow-x-auto">
        <table class="min-w-full">
          <thead class="bg-white/40 dark:bg-black/20">
            <tr>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                玩家
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                买家次数
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                累计竞拍奖励
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                累计还款
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                累计金币转移
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                最终净累计
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, idx) in accumulatedBreakdown"
              :key="idx"
              :class="
                row.totalNet > 0 ? 'bg-emerald-500/5' : row.totalNet < 0 ? 'bg-red-500/5' : ''
              "
            >
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">{{ row.nickname }}</td>
              <td class="px-4 py-3 text-sm text-gray-600 dark:text-gray-400">
                {{ playerSummary[idx]?.buyerCount ?? 0 }}
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ fmt(row.totalPoolShare) }} 万
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ fmt(row.totalReturnOrProfitShare) }} 万
              </td>
              <td
                class="px-4 py-3 text-sm font-mono font-bold"
                :class="
                  row.totalNet > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.totalNet < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-gray-900 dark:text-gray-100'
                "
              >
                {{ fmtSigned(row.totalNet) }} 万
              </td>
              <td
                class="px-4 py-3 text-sm font-mono"
                :class="
                  row.totalFinalNet > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : row.totalFinalNet < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-gray-900 dark:text-gray-100'
                "
              >
                {{ fmtSigned(row.totalFinalNet) }} 万
              </td>
            </tr>
            <!-- 手续费合计行 -->
            <tr class="bg-red-500/5 border-t-2 border-red-500/20">
              <td
                class="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 font-medium"
                colspan="5"
              >
                手续费合计（游戏收走）
              </td>
              <td class="px-4 py-3 text-sm font-mono text-red-600 dark:text-red-400">
                −{{ fmt(totalFee) }} 万
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        累计金币转移：正=应收金币，负=应付金币（玩家间转账依据）；最终净累计=含游戏抽成后的总盈亏
      </p>
    </div>

    <!-- 结算结果（单独一列，表格展示） -->
    <div
      v-if="totalRounds > 0"
      ref="settlementCardRef"
      class="bg-gradient-to-br from-amber-500/5 to-orange-500/5 dark:from-amber-500/10 dark:to-orange-500/10 backdrop-blur-lg rounded-2xl p-6 border-2 border-amber-500/20"
    >
      <div class="flex items-center justify-between mb-4">
        <div class="flex items-center gap-2">
          <ArrowRightLeft class="w-4 h-4 text-amber-500" />
          <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">结算结果</h3>
          <span class="text-xs text-gray-500 dark:text-gray-400">一次性转账</span>
        </div>
      </div>

      <div v-if="settlement.length === 0" class="text-center py-8">
        <p class="text-gray-500 dark:text-gray-400 text-sm">所有玩家账目两清，无需转账</p>
      </div>

      <div v-else class="overflow-x-auto">
        <table class="min-w-full">
          <thead class="bg-white/40 dark:bg-black/20">
            <tr>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider w-12"
              >
                #
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                付款方
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                收款方
              </th>
              <th
                class="px-4 py-2 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                转账金额
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, idx) in settlement"
              :key="idx"
              class="border-t border-white/30 dark:border-white/5"
            >
              <td class="px-4 py-3 text-sm text-gray-500 dark:text-gray-400 font-mono">
                {{ idx + 1 }}
              </td>
              <td class="px-4 py-3 text-sm font-bold text-red-600 dark:text-red-400">
                {{ row.from }}
              </td>
              <td class="px-4 py-3 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                {{ row.to }}
              </td>
              <td
                class="px-4 py-3 text-sm font-mono font-bold text-right text-gray-900 dark:text-gray-100"
              >
                {{ fmt(row.amount) }}
                <span class="text-xs text-gray-500 dark:text-gray-400 font-normal">万</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
        按「累计金币转移」配对：净应付的玩家向净应收的玩家转账，金额已最小化（不含游戏抽成）
      </p>
    </div>

    <!-- 结果区 -->
    <div
      v-if="!isValid"
      class="bg-red-500/10 border border-red-500/30 rounded-2xl p-6 text-center text-red-600 dark:text-red-400"
    >
      <template v-if="roster.length < 2">
        本次名单至少需要 2 人（当前 {{ roster.length }} 人）
      </template>
      <template v-else-if="!buyerId"> 请从本次名单中指定一位买家 </template>
      <template v-else> 参数不合法，请检查输入 </template>
    </div>

    <template v-else-if="result">
      <!-- 本轮预览（单独一列） -->
      <div
        class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
      >
        <div class="text-sm font-medium text-gray-700 dark:text-gray-300 mb-4">
          {{
            config.mode === "self"
              ? "本轮预览（其他玩家还钱给买家）"
              : "本轮预览（非买家把多余的竞拍奖励还给买家）"
          }}
        </div>
        <div class="overflow-x-auto">
          <table class="min-w-full">
            <thead class="bg-white/40 dark:bg-black/20">
              <tr>
                <th
                  class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                >
                  玩家
                </th>
                <th
                  class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                >
                  竞拍奖励
                </th>
                <th
                  class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                >
                  还款
                </th>
                <th
                  class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                >
                  金币转移
                </th>
                <th
                  class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                >
                  最终净
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(row, idx) in result.breakdown"
                :key="idx"
                :class="row.role.includes('买家') ? 'bg-amber-500/5' : ''"
              >
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">{{ row.role }}</td>
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                  {{ fmt(row.poolShare) }} 万
                </td>
                <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                  {{ fmt(row.returnOrProfitShare) }} 万
                </td>
                <td
                  class="px-4 py-3 text-sm font-mono"
                  :class="
                    row.net > 0
                      ? 'text-emerald-600'
                      : row.net < 0
                        ? 'text-red-600'
                        : 'text-gray-900 dark:text-gray-100'
                  "
                >
                  {{ fmtSigned(row.net) }} 万
                </td>
                <td
                  class="px-4 py-3 text-sm font-mono font-medium"
                  :class="
                    row.finalNet > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.finalNet < 0
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-gray-900 dark:text-gray-100'
                  "
                >
                  {{ fmtSigned(row.finalNet) }} 万
                </td>
              </tr>
              <!-- 手续费行（独立栏） -->
              <tr class="bg-red-500/5 border-t-2 border-red-500/20">
                <td
                  class="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 font-medium"
                  colspan="4"
                >
                  {{
                    config.mode === "self"
                      ? "手续费（游戏收走，买家承担）"
                      : "手续费（游戏收走，大家一起付）"
                  }}
                </td>
                <td class="px-4 py-3 text-sm font-mono text-red-600 dark:text-red-400">
                  −{{ fmt(result.fee) }} 万
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="mt-3 text-xs text-gray-500 dark:text-gray-400">
          <template v-if="config.mode === 'self'"
            >竞拍奖励=池子/N，还款=非买家给买家，金币转移=买家+应收/非买家−应付，最终净=含所有金币流</template
          >
          <template v-else
            >竞拍奖励=池子/N，还款=非买家把多余部分还给买家，最终净=每人应得=(V−Fee)/N</template
          >
        </p>
      </div>

      <!-- 每人净收益 + 公式明细（左右两列） -->
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <!-- 左：每人净收益 -->
        <div
          class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
        >
          <h3 class="text-base font-bold text-gray-900 dark:text-gray-100 mb-4">
            {{ config.mode === "self" ? "买家净支出" : "每人净收益" }}
          </h3>
          <div class="space-y-4">
            <div>
              <div class="text-xs text-gray-500 dark:text-gray-400">
                {{ config.mode === "self" ? "买家" : "每人" }}
              </div>
              <div class="mt-1 flex items-baseline gap-1">
                <span
                  class="text-3xl font-bold"
                  :class="
                    result.buyerNet < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  "
                  >{{
                    fmtSigned(result.buyerNet)
                  }}</span
                >
                <span class="text-sm text-gray-500 dark:text-gray-400">万</span>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-3 pt-3 border-t border-white/30 dark:border-white/5">
              <div>
                <div class="text-xs text-gray-500 dark:text-gray-400">手续费</div>
                <div class="mt-0.5 text-sm font-mono text-red-600 dark:text-red-400">
                  −{{ fmt(result.fee) }} 万
                </div>
              </div>
              <div>
                <div class="text-xs text-gray-500 dark:text-gray-400">
                  {{ config.mode === "self" ? "非买家留下" : "竞拍池" }}
                </div>
                <div class="mt-0.5 text-sm font-mono text-gray-900 dark:text-gray-100">
                  {{
                    config.mode === "self" ? fmtSigned(result.nonBuyerGain) : fmt(result.pool)
                  }} 万
                </div>
              </div>
            </div>
          </div>
          <p class="mt-4 text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            <template v-if="config.mode === 'self'">
              买家「{{ buyer?.nickname }}」付手续费买下物品自用，其他玩家按抽佣比例
              {{ (config.commissionRate * 100).toFixed(0) }}% 还钱
            </template>
            <template v-else>
              买家「{{ buyer?.nickname }}」负责买卖，物品卖
              {{ config.marketValue }}万，扣手续费后大家一起赚
            </template>
          </p>
        </div>

        <!-- 右：公式明细（可折叠） -->
        <div
          class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
        >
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
              <dt class="text-gray-600 dark:text-gray-400">拍卖价 P</dt>
              <dd class="font-mono text-gray-900 dark:text-gray-100">
                {{ fmt(config.auctionPrice) }} 万
              </dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-gray-600 dark:text-gray-400">
                手续费 Fee = P × {{ (config.feeRate * 100).toFixed(0) }}%
              </dt>
              <dd class="font-mono text-red-600 dark:text-red-400">−{{ fmt(result.fee) }} 万</dd>
            </div>
            <template v-if="config.mode === 'self'">
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">竞拍池 = P − Fee</dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.pool) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">
                  每人竞拍奖励 = 池子 / {{ roster.length }}
                </dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.share) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">
                  非买家还款（抽佣 {{ (config.commissionRate * 100).toFixed(0) }}% 留下）
                </dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.returnAmount ?? 0) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">非买家留下</dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.keep ?? 0) }} 万
                </dd>
              </div>
              <div
                class="flex justify-between border-t border-white/30 dark:border-white/5 pt-2 mt-2"
              >
                <dt class="text-gray-700 dark:text-gray-300 font-medium">买家净支出</dt>
                <dd
                  class="font-mono"
                  :class="
                    result.buyerNet < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  "
                >
                  {{ fmtSigned(result.buyerNet) }} 万
                </dd>
              </div>
            </template>
            <template v-else>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">竞拍池 = P − Fee</dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.pool) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">
                  每人竞拍奖励 = 池子 / {{ roster.length }}
                </dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.share) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">物品卖出 V</dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(config.marketValue) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">真实总收益 = V − Fee</dt>
                <dd class="font-mono text-emerald-600 dark:text-emerald-400">
                  +{{ fmt(result.profit ?? 0) }} 万
                </dd>
              </div>
              <div class="flex justify-between">
                <dt class="text-gray-600 dark:text-gray-400">非买家还款 = 竞拍奖励 − 每人应得</dt>
                <dd class="font-mono text-gray-900 dark:text-gray-100">
                  {{ fmt(result.share - result.buyerNet) }} 万
                </dd>
              </div>
              <div
                class="flex justify-between border-t border-white/30 dark:border-white/5 pt-2 mt-2"
              >
                <dt class="text-gray-700 dark:text-gray-300 font-medium">
                  每人净收益 = (V − Fee) / {{ roster.length }}
                </dt>
                <dd class="font-mono text-emerald-600 dark:text-emerald-400">
                  {{ fmtSigned(result.buyerNet) }} 万
                </dd>
              </div>
            </template>
          </dl>
        </div>
      </div>

      <!-- 轮次记录（最底部单独一列） -->
      <div
        class="bg-white/50 dark:bg-[#12132b]/50 backdrop-blur-lg rounded-2xl p-6 border border-white/40 dark:border-white/10"
      >
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2">
            <History class="w-4 h-4 text-gray-500 dark:text-gray-400" />
            <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">轮次记录</h3>
            <span class="text-xs text-gray-500 dark:text-gray-400">共 {{ totalRounds }} 轮</span>
          </div>
          <button
            v-if="totalRounds > 0"
            type="button"
            @click="handleClearAllRounds"
            class="text-xs text-gray-500 hover:text-red-500 transition-colors"
          >
            清空全部
          </button>
        </div>

        <div v-if="totalRounds === 0" class="text-center py-8">
          <p class="text-gray-500 dark:text-gray-400 text-sm">
            还没有确认的轮次，计算完成后点击「确认本轮」记录
          </p>
        </div>

        <div v-else class="space-y-3">
          <div
            v-for="r in [...rounds].reverse()"
            :key="r.id"
            class="border border-white/40 dark:border-white/10 rounded-lg overflow-hidden"
          >
            <!-- 轮次头（可点击展开/收起） -->
            <div
              class="w-full flex items-center gap-3 px-4 py-3 bg-white/40 dark:bg-black/20 hover:bg-white/60 dark:hover:bg-black/30 transition-colors cursor-pointer"
            >
              <button
                type="button"
                class="flex flex-1 items-center gap-3 min-w-0 text-left"
                @click="toggleRoundExpand(r.id)"
              >
                <component
                  :is="isRoundExpanded(r.id) ? ChevronDown : ChevronRight"
                  class="w-4 h-4 text-gray-500 dark:text-gray-400 shrink-0"
                />
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="text-sm font-bold text-gray-900 dark:text-gray-100"
                      >第 {{ r.roundNo }} 轮</span
                    >
                    <span
                      class="px-1.5 py-0.5 text-[10px] font-medium rounded"
                      :class="
                        r.mode === 'self'
                          ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                          : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      "
                      >{{
                        r.mode === "self" ? "自购" : "收益"
                      }}</span
                    >
                    <span class="text-xs text-gray-500 dark:text-gray-400"
                      >买家：{{ r.buyerNickname }}</span
                    >
                  </div>
                  <div class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                    拍卖价 {{ r.auctionPrice }}万 · 手续费 {{ r.feeRate * 100 }}% ·
                    {{ formatTime(r.createdAt) }}
                  </div>
                </div>
              </button>
              <div class="flex items-center gap-2 shrink-0">
                <span class="text-xs text-gray-500 dark:text-gray-400 hidden sm:inline">
                  {{ r.mode === "self" ? "买家净" : "每人净" }}
                </span>
                <span
                  class="text-sm font-mono"
                  :class="
                    r.buyerNet < 0
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  "
                  >{{ fmtSigned(r.buyerNet) }}
                  万</span
                >
                <button
                  type="button"
                  @click.stop="removeRound(r.id)"
                  class="p-2 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-500/10 transition-colors"
                  title="删除该轮"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <!-- 轮次明细（展开时） -->
            <div
              v-if="isRoundExpanded(r.id)"
              class="px-4 py-3 bg-white/30 dark:bg-black/10 border-t border-white/30 dark:border-white/5"
            >
              <table class="min-w-full">
                <thead>
                  <tr>
                    <th
                      class="px-2 py-1.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      玩家
                    </th>
                    <th
                      class="px-2 py-1.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      竞拍奖励
                    </th>
                    <th
                      class="px-2 py-1.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      还款
                    </th>
                    <th
                      class="px-2 py-1.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      金币转移
                    </th>
                    <th
                      class="px-2 py-1.5 text-left text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      最终净
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, idx) in r.breakdown" :key="idx">
                    <td class="px-2 py-1.5 text-sm text-gray-900 dark:text-gray-100">
                      {{ row.role }}
                    </td>
                    <td class="px-2 py-1.5 text-sm text-gray-900 dark:text-gray-100">
                      {{ fmt(row.poolShare) }} 万
                    </td>
                    <td class="px-2 py-1.5 text-sm text-gray-900 dark:text-gray-100">
                      {{ fmt(row.returnOrProfitShare) }} 万
                    </td>
                    <td
                      class="px-2 py-1.5 text-sm font-mono"
                      :class="
                        row.net > 0
                          ? 'text-emerald-600'
                          : row.net < 0
                            ? 'text-red-600'
                            : 'text-gray-900 dark:text-gray-100'
                      "
                    >
                      {{ fmtSigned(row.net) }} 万
                    </td>
                    <td
                      class="px-2 py-1.5 text-sm font-mono font-medium"
                      :class="
                        row.finalNet > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : row.finalNet < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-gray-900 dark:text-gray-100'
                      "
                    >
                      {{ fmtSigned(row.finalNet) }} 万
                    </td>
                  </tr>
                  <tr class="border-t border-white/30 dark:border-white/5">
                    <td
                      class="px-2 py-1.5 text-sm text-gray-700 dark:text-gray-300 font-medium"
                      colspan="4"
                    >
                      手续费
                    </td>
                    <td class="px-2 py-1.5 text-sm font-mono text-red-600 dark:text-red-400">
                      −{{ fmt(r.fee) }} 万
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 导出专用：轮次记录全表（平时不可见，仅截图时包含） -->
    <div
      v-if="totalRounds > 0"
      ref="roundsTableRef"
      class="absolute opacity-0 pointer-events-none -z-10 bg-gradient-to-br from-purple-500/5 to-pink-500/5 dark:from-purple-500/10 dark:to-pink-500/10 backdrop-blur-lg rounded-2xl p-6 border-2 border-purple-500/20"
      style="top:0;left:0;width:100%;"
      aria-hidden="true"
    >
      <div class="flex items-center gap-2 mb-4">
        <History class="w-4 h-4 text-purple-500" />
        <h3 class="text-base font-bold text-gray-900 dark:text-gray-100">轮次记录</h3>
        <span class="text-xs text-gray-500 dark:text-gray-400">共 {{ totalRounds }} 轮</span>
      </div>
      <div class="overflow-x-auto">
        <table class="min-w-full">
          <thead class="bg-white/40 dark:bg-black/20">
            <tr>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                轮次
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                买家
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                模式
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                拍卖价
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                手续费率
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                抽佣/物品价值
              </th>
              <th
                class="px-4 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
              >
                手续费
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in rounds"
              :key="r.id"
              class="border-t border-white/30 dark:border-white/5"
            >
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                第 {{ r.roundNo }} 轮
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ r.buyerNickname }}
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ r.mode === "self" ? "自购" : "收益" }}
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ fmt(r.auctionPrice) }} 万
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{ (r.feeRate * 100).toFixed(0) }}%
              </td>
              <td class="px-4 py-3 text-sm text-gray-900 dark:text-gray-100">
                {{
                  r.mode === "self"
                    ? `抽佣 ${(r.commissionRate * 100).toFixed(0)}%`
                    : `${fmt(r.marketValue)} 万`
                }}
              </td>
              <td class="px-4 py-3 text-sm font-mono text-red-600 dark:text-red-400">
                −{{ fmt(r.fee) }} 万
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- PlayerDialog 弹窗 -->
    <PlayerDialog
      v-if="showPlayerDialog"
      :player="editingPlayer ?? undefined"
      @submit="handlePlayerDialogSubmit"
      @cancel="handlePlayerDialogCancel"
    />
  </div>
</template>
