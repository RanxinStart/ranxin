<script setup lang="ts">
import { ArrowLeft, ArrowRight, ExternalLink, Globe2, House, RotateCw, X } from "@lucide/vue";
import { useStorage } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useEmbeddedBrowser } from "@/composables/useEmbeddedBrowser";
import { browserAddress, browserSites } from "@/lib/browserAddress";
import { browserRequest } from "@/lib/webTargets";

const address = ref("");
const busy = ref(false);
const { bridge, error, shown, home, launched, navigate, control, openSystemBrowser, whenVisible } =
  useEmbeddedBrowser(address);
const saved = useStorage<string[]>("ranxin:v5:browser:recent-origins:1", []);
const recent = computed(() => browserSites(saved.value));
async function act(action: "navigate" | "back" | "forward" | "reload", raw = address.value) {
  if (!bridge || busy.value) return;
  error.value = "";
  busy.value = true;
  try {
    if (action === "navigate") {
      const url = browserAddress(raw);
      if (!url) {
        error.value = "请输入有效的 HTTP(S) 地址，不要把账号密码写进网址。";
        return;
      }
      document.querySelector<HTMLInputElement>("[data-browser-app] input")?.blur();
      address.value = url.href;
      await navigate(url);
      saved.value = browserSites([url.origin, ...recent.value]);
    } else {
      await control(action);
    }
  } catch (reason) {
    error.value =
      reason === "未知的浏览器操作。"
        ? "当前桌面版尚不支持内嵌网页，请更新并重启工作台。"
        : reason instanceof Error
          ? reason.message
          : String(reason);
  } finally {
    busy.value = false;
  }
}
async function openInSystemBrowser() {
  if (!bridge || !launched.value || home.value || busy.value) return;
  error.value = "";
  busy.value = true;
  try {
    await openSystemBrowser();
  } catch (reason) {
    error.value = reason instanceof Error ? reason.message : String(reason);
  } finally {
    busy.value = false;
  }
}
watch(
  [browserRequest, busy],
  ([url, working], _, cleanup) => {
    if (!url || working || !bridge) return;
    cleanup(
      whenVisible(() => {
        if (browserRequest.value !== url) return;
        browserRequest.value = undefined;
        void act("navigate", url.href);
      }),
    );
  },
  { immediate: true, flush: "post" },
);
</script>

<template>
  <section data-browser-app class="flex h-full min-h-0 flex-col bg-paper">
    <form
      class="flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line bg-surface p-2"
      @submit.prevent="act('navigate')"
    >
      <button
        type="button"
        class="shell-control"
        aria-label="后退"
        title="后退"
        :disabled="!launched || busy"
        @click="act('back')"
      >
        <ArrowLeft :size="16" />
      </button>
      <button
        type="button"
        class="shell-control"
        aria-label="前进"
        title="前进"
        :disabled="!launched || busy"
        @click="act('forward')"
      >
        <ArrowRight :size="16" />
      </button>
      <button
        type="button"
        class="shell-control"
        aria-label="刷新网页"
        title="刷新网页"
        :disabled="!launched || busy"
        @click="act('reload')"
      >
        <RotateCw :size="15" />
      </button>
      <button
        type="button"
        class="shell-control"
        title="起始页"
        aria-label="起始页"
        :disabled="!launched || busy"
        :aria-pressed="home"
        @click="
          home = !home;
          error = '';
        "
      >
        <House :size="16" />
      </button>
      <input
        v-model="address"
        type="text"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        aria-label="网址"
        placeholder="输入网址，如 tools.ranxin.cc"
        class="h-9 min-w-32 flex-1 rounded-lg border border-line bg-paper px-3 text-sm outline-none focus:border-accent"
        :disabled="!bridge"
      >
      <button
        type="submit"
        class="h-9 shrink-0 rounded-lg bg-accent px-3 text-sm text-white disabled:opacity-40"
        :disabled="!bridge || busy"
      >
        前往
      </button>
      <button
        type="button"
        class="shell-control"
        title="使用系统浏览器打开"
        aria-label="使用系统浏览器打开"
        :disabled="!bridge || !launched || home || busy"
        @click="openInSystemBrowser"
      >
        <ExternalLink :size="16" aria-hidden="true" />
      </button>
    </form>
    <p v-if="error" role="alert" class="shrink-0 px-3 py-1 text-sm text-ochre">{{ error }}</p>
    <div
      ref="viewport"
      data-browser-viewport
      class="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden"
    >
      <div
        v-if="!home && !shown"
        class="grid h-full place-content-center justify-items-center gap-3 text-sm text-ink-soft"
      >
        <Globe2 :size="28" aria-hidden="true" />切回浏览器即可继续浏览
      </div>
      <div v-if="home" class="h-full overflow-y-auto p-4 sm:p-7">
        <div class="mx-auto flex max-w-lg flex-col items-start gap-3">
          <Globe2 :size="28" class="text-accent" aria-hidden="true" />
          <h2 class="text-xl font-semibold">浏览器</h2>
          <p v-if="bridge" class="text-sm leading-relaxed text-ink-soft">
            输入网址，直接在此窗口浏览网页。
          </p>
          <p v-else class="text-sm text-ink-soft">请用 workbench.exe 进行内嵌浏览。</p>

          <div v-if="bridge" class="flex flex-wrap gap-2">
            <button
              type="button"
              class="flex min-h-9 items-center gap-2 rounded-lg bg-accent-soft px-3 text-sm text-accent"
              :disabled="busy"
              @click="act('navigate', 'https://tools.ranxin.cc')"
            >
              <Globe2 :size="14" />打开 Ranxin Tools
            </button>
            <button
              v-if="launched"
              type="button"
              class="min-h-9 rounded-lg border border-line px-3 text-sm hover:bg-surface"
              :disabled="busy"
              @click="home = false"
            >
              返回当前网页
            </button>
          </div>
          <div
            v-if="recent.length"
            class="mt-2 w-full rounded-xl border border-line bg-surface p-2"
          >
            <div class="flex items-center justify-between px-1 text-xs text-ink-soft">
              最近站点
              <button
                type="button"
                class="flex min-h-8 items-center gap-1 rounded-lg px-2 hover:bg-paper"
                @click="saved = []"
              >
                <X :size="12" />清空记录
              </button>
            </div>
            <button
              v-for="site in recent"
              :key="site"
              type="button"
              class="block min-h-9 w-full truncate rounded-lg px-2 text-left text-sm hover:bg-paper"
              :disabled="!bridge || busy"
              @click="act('navigate', site)"
            >
              {{ site }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
