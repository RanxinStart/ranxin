<script setup lang="ts">
import { ArrowLeft, ArrowRight, Clock3, Globe2, RotateCw } from "@lucide/vue";
import { computed, inject, ref } from "vue";
import { appContextKey } from "@/desktop/types";

const context = inject(appContextKey, null);

/** 只允许 http(s)，避免 javascript: 等危险协议 */
function normalizeUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const candidate = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(candidate);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/** 支持通过 app 参数直接带入初始地址：字符串或 { url: string } */
function initialUrl(): string | null {
  const params = context?.params;
  if (typeof params === "string") return normalizeUrl(params);
  if (params && typeof params === "object" && "url" in params) {
    const url = (params as { url?: unknown }).url;
    if (typeof url === "string") return normalizeUrl(url);
  }
  return null;
}

const HISTORY_KEY = "ranxin-browser-history";
const HISTORY_LIMIT = 10;

/** 从 localStorage 恢复历史，过滤非法地址与超量条目 */
function loadHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => normalizeUrl(item))
      .filter((item): item is string => item !== null)
      .slice(0, HISTORY_LIMIT);
  } catch {
    return [];
  }
}

const addressHistory = ref<string[]>(loadHistory());

function saveHistory() {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(addressHistory.value));
  } catch {
    // 隐私模式或存储配额不足时静默跳过，不影响浏览
  }
}

/** 仅记录输入框提交的地址：最新在前、去重、上限 10 条 */
function recordHistory(url: string) {
  addressHistory.value = [url, ...addressHistory.value.filter((item) => item !== url)].slice(
    0,
    HISTORY_LIMIT,
  );
  saveHistory();
}

const first = initialUrl();
const address = ref(first ?? "");
const currentUrl = ref(first ?? "");
const historyStack = ref<string[]>(first ? [first] : []);
const historyIndex = ref(first ? 0 : -1);
/** 刷新与历史跳转都通过重建 iframe 完成，跨域时也能可靠生效 */
const frameKey = ref(0);
const error = ref("");

const canGoBack = computed(() => historyIndex.value > 0);
const canGoForward = computed(() => historyIndex.value < historyStack.value.length - 1);

function navigate(raw: string, record = false) {
  const url = normalizeUrl(raw);
  if (!url) {
    error.value = "请输入有效的 http(s) 地址";
    return;
  }
  error.value = "";
  if (record) recordHistory(url);
  if (url !== currentUrl.value) {
    historyStack.value = [...historyStack.value.slice(0, historyIndex.value + 1), url];
    historyIndex.value = historyStack.value.length - 1;
    currentUrl.value = url;
  }
  address.value = url;
  frameKey.value += 1;
}

function goBack() {
  if (!canGoBack.value) return;
  historyIndex.value -= 1;
  currentUrl.value = historyStack.value[historyIndex.value];
  address.value = currentUrl.value;
  error.value = "";
  frameKey.value += 1;
}

function goForward() {
  if (!canGoForward.value) return;
  historyIndex.value += 1;
  currentUrl.value = historyStack.value[historyIndex.value];
  address.value = currentUrl.value;
  error.value = "";
  frameKey.value += 1;
}

function reload() {
  frameKey.value += 1;
}

function goHome() {
  currentUrl.value = "";
  address.value = "";
  historyStack.value = [];
  historyIndex.value = -1;
  error.value = "";
  frameKey.value = 0;
}
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-slate-50">
    <div class="flex shrink-0 items-center gap-1.5 border-b border-slate-200 bg-white/90 px-3 py-2">
      <span
        class="mr-1 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-sky-500 text-white"
        aria-hidden="true"
      >
        <Globe2 class="h-4 w-4" :stroke-width="2.2" />
      </span>
      <button
        type="button"
        class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-30"
        :disabled="!canGoBack"
        title="返回"
        @click="goBack"
      >
        <ArrowLeft class="h-4 w-4" />
      </button>
      <button
        type="button"
        class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-30"
        :disabled="!canGoForward"
        title="前进"
        @click="goForward"
      >
        <ArrowRight class="h-4 w-4" />
      </button>
      <button
        type="button"
        class="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-30"
        :disabled="!currentUrl"
        title="刷新"
        @click="reload"
      >
        <RotateCw class="h-4 w-4" />
      </button>
      <input
        v-model="address"
        type="text"
        inputmode="url"
        spellcheck="false"
        placeholder="输入网址，如 tools.ranxin.cc"
        class="mx-1 h-8 min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 outline-none transition-colors focus:border-sky-400 focus:bg-white"
        @keydown.enter="navigate(address, true)"
      >
      <button
        type="button"
        class="h-8 shrink-0 rounded-lg bg-sky-500 px-3 text-sm font-semibold text-white transition-colors hover:bg-sky-600"
        @click="navigate(address, true)"
      >
        前往
      </button>
      <button
        v-if="currentUrl"
        type="button"
        class="h-8 shrink-0 rounded-lg px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700"
        @click="goHome"
      >
        首页
      </button>
    </div>

    <p v-if="error" class="shrink-0 bg-rose-50 px-4 py-1.5 text-xs text-rose-600">{{ error }}</p>

    <div
      v-if="!currentUrl"
      class="flex min-h-0 flex-1 flex-col items-center justify-center px-8 py-12"
    >
      <div class="grid h-20 w-20 place-items-center rounded-[28px] bg-sky-500/10 text-sky-500">
        <Globe2 class="h-10 w-10" :stroke-width="1.7" />
      </div>
      <h2 class="mt-6 text-xl font-semibold text-slate-700">浏览器</h2>
      <p class="mt-2 max-w-sm text-center text-sm leading-relaxed text-slate-500">
        在上方输入网址后按回车，内容会在这个窗口里打开。
      </p>
      <button
        type="button"
        class="mt-6 rounded-full border border-slate-200 bg-white px-5 py-2 text-sm font-medium text-slate-600 shadow-sm transition-colors hover:border-sky-300 hover:text-sky-600"
        @click="navigate('https://tools.ranxin.cc')"
      >
        打开 Ranxin Tools
      </button>

      <div v-if="addressHistory.length" class="mt-8 w-full max-w-sm">
        <div class="mb-2 flex items-center justify-between px-1">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            历史记录
          </span>
          <span class="text-[10px] text-slate-400"
            >{{ addressHistory.length }}/{{ HISTORY_LIMIT }}</span
          >
        </div>
        <ul
          class="h-[108px] overflow-y-auto rounded-xl border border-slate-200 bg-white/80 p-1.5 shadow-sm"
        >
          <li v-for="url in addressHistory" :key="url">
            <button
              type="button"
              class="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-slate-600 transition-colors hover:bg-sky-50 hover:text-sky-600"
              @click="navigate(url)"
            >
              <Clock3 class="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <span class="truncate">{{ url }}</span>
            </button>
          </li>
        </ul>
      </div>

      <p class="mt-8 max-w-sm text-center text-xs leading-relaxed text-slate-400">
        部分网站禁止被 iframe 嵌入或限制第三方登录态，遇到空白页时可在系统浏览器中打开。
      </p>
    </div>

    <iframe
      v-else
      :key="frameKey"
      :src="currentUrl"
      title="浏览器内容"
      class="min-h-0 w-full flex-1 border-0 bg-white"
      referrerpolicy="no-referrer-when-downgrade"
    />
  </div>
</template>
