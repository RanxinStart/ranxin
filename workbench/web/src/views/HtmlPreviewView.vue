<script setup lang="ts">
import { RotateCw } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { useEmbeddedBrowser } from "@/composables/useEmbeddedBrowser";
import { useSamplePreviewBuild } from "@/composables/useSamplePreviewBuild";
import { previewByPath } from "@/lib/webTargets";

const page = previewByPath(useRoute().path);
const { bridge, shown, launched, error, navigate, control, whenVisible } = useEmbeddedBrowser(
  ref(""),
  page?.id,
);
const { enabled, current, next, load } = useSamplePreviewBuild(page?.url);
const busy = ref(false);
const frameVersion = ref(0);
const date = new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium", timeStyle: "short" });
async function open() {
  if (!page || (!bridge && !enabled) || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    await load(async () => {
      if (!bridge) frameVersion.value++;
      else if (launched.value) await control("reload");
      else await navigate(page.url);
    });
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}
let cancel: (() => void) | undefined;
onMounted(() => {
  if (page && bridge) cancel = whenVisible(open);
  else if (enabled) void open();
});
onBeforeUnmount(() => cancel?.());
</script>
<template>
  <section class="flex h-full min-h-0 flex-col bg-paper" data-html-preview>
    <header
      class="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-2 py-1 text-xs text-ink-soft"
    >
      <span class="flex-1">HTML 预览</span>
      <div v-if="enabled" class="flex flex-wrap items-center gap-x-2 gap-y-1" role="status">
        <template v-if="current">
          <span>当前：{{ current.version }}</span>
          <time :datetime="current.builtAt" :title="current.builtAt">
            构建于 {{ date.format(new Date(current.builtAt)) }}
          </time>
        </template>
        <span v-else>当前版本暂不可核实</span>
        <span v-if="next" class="font-medium text-accent">可更新 · {{ next.version }}</span>
      </div>
      <button
        v-if="page && (bridge || enabled)"
        type="button"
        class="shell-control"
        :aria-label="enabled ? '刷新此应用' : '刷新预览'"
        :title="enabled ? '刷新此应用' : '刷新预览'"
        :disabled="busy"
        @click="open"
      >
        <RotateCw :size="15" aria-hidden="true" />
      </button>
    </header>
    <div
      ref="viewport"
      data-html-viewport
      class="relative mx-2 mb-2 min-h-0 flex-1 overflow-hidden"
    >
      <div v-if="!page" class="grid h-full place-content-center text-sm text-ink-soft">
        请从创作空间重新选择页面。
      </div>
      <iframe
        v-else-if="!bridge && (!enabled || frameVersion > 0)"
        :key="frameVersion"
        class="block size-full border-0"
        :title="page.label"
        sandbox="allow-scripts"
        referrerpolicy="no-referrer"
        :src="page.url.pathname + '?preview=desktop' + page.url.hash"
      ></iframe>
      <div
        v-else-if="error"
        class="grid h-full place-content-center justify-items-center gap-2 p-4 text-sm text-ochre"
        role="alert"
      >
        <span>无法加载预览，请确认使用最新版工作台。</span>
        <span>{{ error }}</span>
        <button type="button" class="btn-quiet" @click="open">重试</button>
      </div>
      <div
        v-else-if="!shown"
        role="status"
        class="grid h-full place-content-center text-sm text-ink-soft"
      >
        {{ launched ? "切回窗口即可继续预览" : "正在打开 HTML…" }}
      </div>
    </div>
  </section>
</template>
