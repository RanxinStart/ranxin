<script setup lang="ts">
// 网络活动 —— 全局汇总视图。
//
// 这里只做「看」：所有游戏的历史会话按时间倒序聚在一起，选一局看它的连接清单。
// 拦截的建立/撤销不在这页，它属于启动流程（GameItemStart），这页不参与启动，
// 因此也不需要管理员权限。
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, ref } from "vue";
import { useMessage } from "naive-ui";
import {
  netActivityClearAll,
  netActivityOverview,
  netActivityRecords,
  type GlobalSession,
  type NetRecord,
} from "@/rust/netActivity";
import { usePopupWindowsDialog } from "@/popup/Popup/WindowsDialog";

const message = useMessage();

const sessions = ref<GlobalSession[]>([]);
const currentId = ref("");
const records = ref<NetRecord[]>([]);
const offset = ref(0);
const hasMore = ref(false);
const loading = ref(false);
const loadingRecords = ref(false);
const error = ref("");
/** 上次加载时该会话的记录数：用来判断"要不要因为新增记录而重载" */
const lastCount = ref(-1);

const PAGE = 100;

const current = computed(
  () => sessions.value.find((s) => s.id === currentId.value) ?? null,
);

const stats = computed(() => {
  let conn = 0;
  let denied = 0;
  const games = new Set<string>();
  for (const s of sessions.value) {
    conn += s.records;
    denied += s.denied;
    if (s.game) games.add(s.game.toLowerCase());
  }
  return {
    sessions: sessions.value.length,
    records: conn,
    denied,
    games: games.size,
  };
});

async function refresh() {
  loading.value = true;
  error.value = "";
  try {
    sessions.value = await netActivityOverview(200);
    if (sessions.value.length === 0) {
      currentId.value = "";
      records.value = [];
      hasMore.value = false;
      return;
    }
    // 默认选最近一局：进页面就有内容，不用先点一次
    if (!sessions.value.some((s) => s.id === currentId.value)) {
      currentId.value = sessions.value[0].id;
    }
    await reload();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loading.value = false;
  }
}

async function reload() {
  const s = current.value;
  records.value = [];
  offset.value = 0;
  hasMore.value = false;
  if (!s) return;
  loadingRecords.value = true;
  try {
    const first = await netActivityRecords(s.file, 0, PAGE);
    records.value = first;
    offset.value = first.length;
    hasMore.value = first.length === PAGE;
    lastCount.value = s.records;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    loadingRecords.value = false;
  }
}

async function loadMore() {
  const s = current.value;
  if (!s) return;
  try {
    const next = await netActivityRecords(s.file, offset.value, PAGE);
    records.value = records.value.concat(next);
    offset.value += next.length;
    hasMore.value = next.length === PAGE;
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  }
}

async function clearAll() {
  const r = await usePopupWindowsDialog({
    title: "清空全部记录",
    width: 440,
    height: "auto",
    showClose: false,
    content: "会删除所有游戏的全部会话记录，不影响游戏本身，也无法恢复。",
  });
  if (!r?.confirmed) return;
  try {
    const n = await netActivityClearAll();
    message.success(`已清空 ${n} 份记录`);
    await refresh();
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  }
}

function shortTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || "—";
  return d.toLocaleString();
}

function target(r: NetRecord) {
  return r.domain ? `${r.domain}:${r.port}` : `${r.remote}:${r.port}`;
}

// ─── 自动刷新 ────────────────────────────────────────────────────────────────
// 辅助进程是边发生边写文件的，但页面不会自己知道。5 秒一次足够"看起来是活的"，
// 又不至于每帧都在读盘。
let timer: number | undefined;

function stopPolling() {
  if (timer !== undefined) {
    window.clearInterval(timer);
    timer = undefined;
  }
}

function startPolling() {
  stopPolling();
  timer = window.setInterval(refreshQuiet, 5000);
}

/**
 * 静默刷新：只更新列表与「当前这一局」的记录。
 *
 * 不用 `refresh()` 是因为它会重置选中项——用户正在看第 3 局，5 秒后被弹回最新一局
 * 就没法看了。这里只有记录数真的变了才重载，避免覆盖已「加载更多」的内容。
 */
async function refreshQuiet() {
  if (loading.value || loadingRecords.value) return;
  try {
    const list = await netActivityOverview(200);
    sessions.value = list;
    if (list.length === 0) {
      currentId.value = "";
      records.value = [];
      return;
    }
    const cur = list.find((s) => s.id === currentId.value);
    if (!cur) {
      currentId.value = list[0].id;
      await reload();
      return;
    }
    if (cur.records !== lastCount.value) await reload();
  } catch {
    // 轮询失败不打扰用户：下一次会重试，错误由手动刷新时的 `error` 呈现
  }
}

onMounted(() => {
  refresh();
  startPolling();
});
onActivated(() => {
  refreshQuiet();
  startPolling();
});
onDeactivated(stopPolling);
onUnmounted(stopPolling);
</script>

<template>
  <section class="h-full relative flex flex-col">
    <header class="relative z-[1] flex items-center justify-center p-[20px_40px_12px] gap-6">
      <div class="flex-1 h-[2px] max-w-[150px] bg-gradient-to-r from-transparent to-[var(--color-primary)]"></div>
      <div class="text-center">
        <h1 class="flex items-center justify-center gap-2.5 m-0 text-2xl font-bold">
          <span class="text-[28px]">🛰️</span>
          <span class="title-gradient">网络活动</span>
        </h1>
        <p class="mt-1 text-[11px] tracking-[4px] text-[var(--color-text-muted)]">— 谁在连、连去哪 —</p>
      </div>
      <div class="flex-1 h-[2px] max-w-[150px] bg-gradient-to-r from-[var(--color-secondary)] to-transparent"></div>
    </header>

    <div class="relative z-[1] flex-1 overflow-y-auto px-10 pb-6">
      <!-- 汇总 -->
      <div class="net-stats">
        <div class="net-stat">
          <span class="net-stat-num">{{ stats.sessions }}</span>
          <span class="net-stat-label">局</span>
        </div>
        <div class="net-stat">
          <span class="net-stat-num">{{ stats.records }}</span>
          <span class="net-stat-label">条连接</span>
        </div>
        <div class="net-stat">
          <span class="net-stat-num net-deny">{{ stats.denied }}</span>
          <span class="net-stat-label">被拦截</span>
        </div>
        <div class="net-stat">
          <span class="net-stat-num">{{ stats.games }}</span>
          <span class="net-stat-label">个游戏</span>
        </div>
        <div class="flex-1"></div>
        <button class="net-btn" :disabled="loading" @click="refresh">刷新</button>
        <button
          v-if="sessions.length"
          class="net-btn net-btn-danger"
          @click="clearAll"
        >
          清空全部
        </button>
      </div>

      <p v-if="loading" class="net-hint py-10">读取中…</p>

      <div v-else-if="sessions.length === 0" class="net-empty">
        <p class="text-sm text-[var(--color-text-muted-2)]">还没有任何记录。</p>
        <p class="mt-2 text-xs text-[var(--color-text-muted-3)]">
          在游戏启动项里打开「阻止联网」启动一次，这里会汇总每一局的连接清单。
        </p>
      </div>

      <div v-else class="flex gap-4 items-start">
        <!-- 会话列表 -->
        <div class="net-list">
          <div class="net-list-head">最近 {{ sessions.length }} 局</div>
          <button
            v-for="s in sessions"
            :key="s.id"
            class="net-session"
            :class="{ active: s.id === currentId }"
            :title="s.game || s.id"
            @click="currentId = s.id; reload()"
          >
            <span class="net-session-time">{{ shortTime(s.startedAt) }}</span>
            <span class="net-session-game">{{ s.gameName || "未知程序" }}</span>
            <span class="net-session-nums">
              <span>{{ s.records }} 条</span>
              <span v-if="s.denied" class="net-deny">拦 {{ s.denied }}</span>
            </span>
          </button>
        </div>

        <!-- 记录 -->
        <div class="net-detail">
          <div class="net-detail-head">
            <span class="text-sm text-[var(--color-text-primary)]">
              {{ current ? shortTime(current.startedAt) : "" }}
            </span>
            <span v-if="current?.game" class="net-path" :title="current.game">
              {{ current.game }}
            </span>
            <span v-if="current && current.dropped" class="text-xs text-[var(--color-text-muted-3)]">
              溢出丢弃 {{ current.dropped }}
            </span>
          </div>

          <div class="net-table">
            <div class="net-row net-head">
              <span>时间</span><span>协议</span><span>目标</span><span>结果</span><span>用途</span>
            </div>
            <div v-for="(r, i) in records" :key="i" class="net-row">
              <span class="text-[var(--color-text-muted-3)]">{{ shortTime(r.t) }}</span>
              <span class="text-[var(--color-text-muted-2)]">{{ r.proto }}</span>
              <span :title="r.remote">{{ target(r) }}</span>
              <span :class="r.result === '拒绝' ? 'net-deny' : 'net-allow'">{{ r.result }}</span>
              <span class="text-[var(--color-text-muted-3)]">{{ r.usage || "—" }}</span>
            </div>
            <p v-if="loadingRecords" class="net-hint py-3">读取中…</p>
            <p v-else-if="records.length === 0" class="net-hint py-3">
              这一局没有捕获到对外连接。
            </p>
          </div>

          <button v-if="hasMore" class="net-btn self-center mt-2" @click="loadMore">
            加载更多
          </button>
        </div>
      </div>

      <p v-if="error" class="net-hint net-deny py-3">{{ error }}</p>
    </div>
  </section>
</template>

<style scoped lang="scss">
.net-stats {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 10px 14px;
  margin-bottom: 14px;
  border-radius: 10px;
  border: 1px solid var(--color-border-purple-3);
  background: var(--color-bg-panel);
}

.net-stat {
  display: flex;
  align-items: baseline;
  gap: 5px;
}

.net-stat-num {
  font-size: 18px;
  font-weight: 700;
  color: var(--color-text-primary);
  font-variant-numeric: tabular-nums;
}

.net-stat-label {
  font-size: 11px;
  color: var(--color-text-muted-3);
}

.net-hint {
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
  color: var(--color-text-muted-3);
}

.net-empty {
  padding: 48px 0;
  text-align: center;
  border-radius: 10px;
  border: 1px dashed var(--color-border-purple-3);
}

.net-btn {
  font-size: 12px;
  padding: 3px 12px;
  border-radius: 6px;
  border: 1px solid var(--color-border-purple-3);
  color: var(--color-text-muted-2);
  background: var(--color-bg-input);
  transition: border-color 0.15s;

  &:hover:not(:disabled) {
    border-color: var(--color-border-purple);
    color: var(--color-text-primary);
  }

  &:disabled {
    opacity: 0.5;
  }
}

.net-btn-danger:hover:not(:disabled) {
  border-color: var(--color-danger);
  color: var(--color-danger);
}

.net-list {
  width: 280px;
  flex-shrink: 0;
  max-height: 560px;
  overflow-y: auto;
  border-radius: 10px;
  border: 1px solid var(--color-border-purple-3);
  background: var(--color-bg-panel);
}

.net-list-head {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 8px 12px;
  font-size: 11px;
  color: var(--color-text-muted-3);
  background: var(--color-bg-card);
  border-bottom: 1px solid var(--color-border-purple-4);
}

.net-session {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 8px 12px;
  text-align: left;
  background: transparent;
  border: none;
  border-bottom: 1px solid var(--color-border-purple-4);
  cursor: pointer;
  transition: background 0.15s;

  &:last-child {
    border-bottom: none;
  }

  &:hover {
    background: var(--color-bg-hover);
  }

  &.active {
    background: var(--color-bg-pink-subtle);
    box-shadow: inset 2px 0 0 var(--color-primary);
  }
}

.net-session-time {
  font-size: 11px;
  color: var(--color-text-muted-3);
}

.net-session-game {
  font-size: 12px;
  color: var(--color-text-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.net-session-nums {
  display: flex;
  gap: 8px;
  font-size: 11px;
  color: var(--color-text-muted-2);
}

.net-detail {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.net-detail-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 22px;
}

.net-path {
  font-size: 11px;
  color: var(--color-text-muted-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}

.net-table {
  max-height: 520px;
  overflow-y: auto;
  border-radius: 10px;
  border: 1px solid var(--color-border-purple-3);
  background: var(--color-bg-panel);
}

.net-row {
  display: grid;
  grid-template-columns: 140px 52px 1fr 44px 64px;
  gap: 8px;
  padding: 5px 10px;
  font-size: 12px;
  color: var(--color-text-primary);
  border-bottom: 1px solid var(--color-border-purple-4);

  &:last-child {
    border-bottom: none;
  }

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.net-head {
  position: sticky;
  top: 0;
  font-size: 11px;
  color: var(--color-text-muted-3);
  background: var(--color-bg-card);
}

.net-deny {
  color: var(--color-danger);
}

.net-allow {
  color: var(--color-text-muted-2);
}
</style>
