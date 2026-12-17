<script setup lang="ts">
import {
  Focus,
  Maximize2,
  Minimize,
  Minimize2,
  Power,
  RefreshCw,
  SlidersHorizontal,
} from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { ref } from "vue";

type NativeAction = "minimize" | "toggleMaximize" | "close";
const props = defineProps<{
  native?: Record<NativeAction, () => Promise<void>>;
  maximized: boolean;
  canFocus: boolean;
}>();
const emit = defineEmits<{ focusApp: [] }>();
const open = ref(false);
const failure = ref("");
function reloadPage() {
  open.value = false;
  window.location.reload();
}
async function runNative(action: NativeAction) {
  if (!props.native) return;
  try {
    await props.native[action]();
    open.value = false;
  } catch {
    failure.value = "工作台未能完成该窗口操作，请重试。";
  }
}
function focusApp() {
  open.value = false;
  emit("focusApp");
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        data-desktop-controls
        aria-label="工作台设置"
        title="工作台设置"
        class="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs font-medium hover:bg-surface/65 aria-expanded:bg-surface/65"
        @click="failure = ''"
      >
        <SlidersHorizontal :size="16" />
        <span class="hidden sm:inline">工作台设置</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="end"
        :side-offset="7"
        :collision-padding="10"
        aria-label="工作台设置"
        data-desktop-controls-panel
        class="z-[900] grid max-h-[var(--reka-popover-content-available-height)] w-[min(17rem,calc(100vw-20px))] gap-1 overflow-auto rounded-2xl border border-line bg-surface/95 p-2 text-ink shadow-xl backdrop-blur-xl"
      >
        <div class="px-2 pt-1 text-[11px] font-semibold text-ink-soft">界面与窗口</div>
        <button
          type="button"
          data-refresh-workspace
          class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-accent-soft"
          @click="reloadPage"
        >
          <RefreshCw :size="15" />刷新界面
        </button>
        <p class="px-2 pb-1 text-xs text-ink-soft">不退出工作台；未保存的页面编辑会丢失。</p>
        <button
          v-if="canFocus"
          type="button"
          class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-accent-soft"
          @click="focusApp"
        >
          <Focus :size="15" />专注最近使用的 App
        </button>
        <template v-if="native">
          <div class="my-0.5 h-px bg-line" />
          <button
            type="button"
            class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-accent-soft"
            @click="runNative('toggleMaximize')"
          >
            <Minimize2 v-if="maximized" :size="15" /><Maximize2 v-else :size="15" />
            {{ maximized ? "还原工作台" : "最大化工作台" }}
          </button>
          <button
            type="button"
            class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm hover:bg-accent-soft"
            @click="runNative('minimize')"
          >
            <Minimize :size="15" />最小化工作台
          </button>
          <button
            type="button"
            class="flex min-h-9 items-center gap-2 rounded-lg px-2 text-left text-sm text-red-600 hover:bg-red-500/10 dark:text-red-300"
            @click="runNative('close')"
          >
            <Power :size="15" />关闭工作台
          </button>
        </template>
        <p v-if="failure" role="status" class="px-2 text-xs text-ochre">{{ failure }}</p>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
