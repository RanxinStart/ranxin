<script setup lang="ts">
import {
  Focus,
  Maximize2,
  Minimize,
  Minimize2,
  Power,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "@lucide/vue";
import { PopoverClose, PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { ref } from "vue";
import { type DesktopPosition, desktopPositions } from "@/lib/desktopPosition";

type NativeAction = "minimize" | "toggleMaximize" | "close";
const props = defineProps<{
  native?: Record<NativeAction, () => Promise<void>>;
  maximized: boolean;
  canFocus: boolean;
}>();
const position = defineModel<DesktopPosition>("position", { required: true });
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
        :side-offset="8"
        :collision-padding="10"
        aria-label="工作台设置"
        data-desktop-controls-panel
        class="z-[900] flex max-h-[var(--reka-popover-content-available-height)] w-[min(21rem,calc(100vw-20px))] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 text-ink shadow-xl backdrop-blur-xl"
      >
        <header class="flex shrink-0 items-center gap-2.5 border-b border-line px-3.5 py-2.5">
          <span
            class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"
            aria-hidden="true"
          >
            <SlidersHorizontal :size="16" />
          </span>
          <h2 class="flex-1 text-sm font-semibold">工作台设置</h2>
          <PopoverClose as-child>
            <button
              type="button"
              aria-label="收起设置"
              class="grid size-8 shrink-0 place-items-center rounded-lg text-ink-soft hover:bg-accent-soft"
            >
              <X :size="16" aria-hidden="true" />
            </button>
          </PopoverClose>
        </header>

        <div
          data-desktop-settings-scroll
          class="min-h-0 overflow-y-auto overscroll-contain px-3.5 py-3"
        >
          <fieldset class="min-w-0" data-desktop-position-settings>
            <legend class="mb-1.5 text-xs font-semibold">操作区位置</legend>
            <div class="grid grid-cols-3 gap-1 rounded-xl bg-paper/55 p-1">
              <label
                v-for="item in desktopPositions"
                :key="item.value"
                class="min-w-0 cursor-pointer"
              >
                <input
                  v-model="position"
                  type="radio"
                  name="workspace-operation-position"
                  :value="item.value"
                  class="peer sr-only"
                >
                <span
                  class="flex min-h-9 items-center justify-center rounded-lg px-1 text-xs text-ink-soft hover:bg-accent-soft/50 peer-checked:bg-accent-soft peer-checked:font-semibold peer-checked:text-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
                >
                  {{ item.label }}
                </span>
              </label>
            </div>
          </fieldset>

          <section class="mt-3 border-t border-line pt-2.5" aria-label="界面操作">
            <h3 class="mb-1 px-1 text-[11px] font-semibold text-ink-soft">界面操作</h3>
            <button
              type="button"
              data-refresh-workspace
              class="flex min-h-10 w-full items-start gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-accent-soft"
              @click="reloadPage"
            >
              <RefreshCw :size="15" class="mt-0.5 shrink-0 text-ink-soft" aria-hidden="true" />
              <span class="min-w-0">
                <span class="block text-xs font-medium">刷新界面</span>
                <span class="mt-0.5 block text-[11px] leading-4 text-ink-soft"
                  >不退出工作台，未保存的页面编辑会丢失。</span
                >
              </span>
            </button>
            <button
              v-if="canFocus"
              type="button"
              class="flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-xs font-medium hover:bg-accent-soft"
              @click="focusApp"
            >
              <Focus :size="15" class="shrink-0 text-ink-soft" aria-hidden="true" />专注最近使用的
              App
            </button>
          </section>

          <section v-if="native" class="mt-2 border-t border-line pt-2.5" aria-label="窗口控制">
            <h3 class="mb-1 px-1 text-[11px] font-semibold text-ink-soft">窗口控制</h3>
            <div class="grid grid-cols-2 gap-1">
              <button
                type="button"
                class="flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg bg-paper/65 px-2 text-xs hover:bg-accent-soft"
                @click="runNative('toggleMaximize')"
              >
                <Minimize2 v-if="maximized" :size="15" class="shrink-0" aria-hidden="true" />
                <Maximize2 v-else :size="15" class="shrink-0" aria-hidden="true" />
                {{ maximized ? "还原工作台" : "最大化工作台" }}
              </button>
              <button
                type="button"
                class="flex min-h-9 min-w-0 items-center gap-1.5 rounded-lg bg-paper/65 px-2 text-xs hover:bg-accent-soft"
                @click="runNative('minimize')"
              >
                <Minimize :size="15" class="shrink-0" aria-hidden="true" />最小化工作台
              </button>
            </div>
            <button
              type="button"
              class="mt-1 flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 text-left text-xs text-red-600 hover:bg-red-500/10 dark:text-red-300"
              @click="runNative('close')"
            >
              <Power :size="15" aria-hidden="true" />关闭工作台
            </button>
          </section>
          <p v-if="failure" role="status" class="mt-1 px-2 text-xs text-ochre">{{ failure }}</p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
