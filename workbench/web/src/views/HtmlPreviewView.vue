<script setup lang="ts">
import { RotateCw } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute } from "vue-router";
import { useEmbeddedBrowser } from "@/composables/useEmbeddedBrowser";
import { previewByPath } from "@/lib/webTargets";

const page = previewByPath(useRoute().path);
const { bridge, shown, launched, error, navigate, control, whenVisible } = useEmbeddedBrowser(
  ref(""),
  page?.id,
);
const busy = ref(false);
async function open() {
  if (!page || !bridge || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    if (launched.value) await control("reload");
    else await navigate(page.url);
  } catch (e) {
    error.value = String(e);
  } finally {
    busy.value = false;
  }
}
let cancel: (() => void) | undefined;
onMounted(() => {
  if (page && bridge) cancel = whenVisible(open);
});
onBeforeUnmount(() => cancel?.());
</script>
<template>
  <section class="flex h-full min-h-0 flex-col bg-paper" data-html-preview>
    <header
      class="flex shrink-0 items-center gap-2 border-b border-line bg-surface px-2 py-1 text-xs text-ink-soft"
    >
      <span class="flex-1">HTML 预览</span>
      <button
        v-if="bridge && page"
        type="button"
        class="shell-control"
        aria-label="刷新预览"
        title="刷新预览"
        :disabled="busy"
        @click="open"
      >
        <RotateCw :size="15" />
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
        v-else-if="!bridge"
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
