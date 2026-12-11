<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
import { useEventListener, useWindowSize } from "@vueuse/core";
import { computed, reactive, ref, watch } from "vue";
import AppHost from "./AppHost.vue";
import AppIcon from "./AppIcon.vue";
import { apps } from "./apps";
import { getAppAnchor } from "./runtime";
import type { AppContext, AppWindow } from "./types";

const props = defineProps<{ window: AppWindow; context: AppContext }>();
const emit = defineEmits<{ focus: []; close: []; minimize: [] }>();
const { width: viewportWidth, height: viewportHeight } = useWindowSize();
const sidePanel = computed(() => apps[props.window.appId].windowKind === "side-panel");
const mobile = computed(() => viewportWidth.value < 640);
const maximized = ref(false);
/** 关闭先播放离场动画，动画结束后再通知桌面移除窗口 */
const closing = ref(false);
const bounds = reactive({ x: 0, y: 0, width: 0, height: 0 });
const initialized = ref(false);
const interaction = ref<{
  mode: "move" | "resize";
  pointerId: number;
  x: number;
  y: number;
  left: number;
  top: number;
  width: number;
  height: number;
} | null>(null);
const minWidth = computed(() =>
  apps[props.window.appId].windowKind === "right-dock"
    ? Math.min(320, viewportWidth.value)
    : Math.min(480, viewportWidth.value),
);
const minHeight = computed(() => Math.min(320, viewportHeight.value));
function fit() {
  const w = viewportWidth.value;
  const h = viewportHeight.value;
  if (!w || !h) return;
  if (!initialized.value) {
    if (apps[props.window.appId].windowKind === "right-dock") {
      // 右侧停靠窗口：贴桌面右缘、占大半屏高，如旧版工具坞般常驻右侧
      bounds.width = Math.min(360, w - 32);
      bounds.height = Math.round(h * 0.86);
      bounds.x = Math.round(w - bounds.width - 18);
      bounds.y = Math.round((h - bounds.height) / 2);
    } else {
      bounds.width =
        props.window.parentWindowId && w >= 900
          ? Math.min(900, w - 320)
          : Math.min(1100, Math.round(w * 0.9));
      bounds.height = Math.round(h * 0.82);
      bounds.x = props.window.parentWindowId && w >= 900 ? 16 : Math.round((w - bounds.width) / 2);
      bounds.y = Math.round((h - bounds.height) / 2);
    }
    initialized.value = true;
  }
  bounds.width = Math.max(minWidth.value, Math.min(bounds.width, w));
  bounds.height = Math.max(minHeight.value, Math.min(bounds.height, h));
}
watch([viewportWidth, viewportHeight], fit, { immediate: true });
const windowStyle = computed(() => {
  if (sidePanel.value)
    return {
      right: mobile.value ? "8px" : "18px",
      top: mobile.value ? "12px" : "72px",
      width: `min(220px, ${Math.max(0, viewportWidth.value - 16)}px)`,
      height: "auto",
      maxHeight: `min(520px, ${Math.max(0, viewportHeight.value - 96)}px)`,
      zIndex: 19,
    };
  if (mobile.value || maximized.value) return { inset: "0", zIndex: props.window.order + 20 };
  return {
    left: `${bounds.x}px`,
    top: `${bounds.y}px`,
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
    zIndex: props.window.order + 20,
  };
});
function begin(event: PointerEvent, mode: "move" | "resize") {
  if (sidePanel.value || mobile.value || maximized.value || event.button !== 0) return;
  event.preventDefault();
  emit("focus");
  interaction.value = {
    mode,
    pointerId: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    left: bounds.x,
    top: bounds.y,
    width: bounds.width,
    height: bounds.height,
  };
}
useEventListener(window, "pointermove", (event: PointerEvent) => {
  const start = interaction.value;
  if (!start || start.pointerId !== event.pointerId) return;
  const dx = event.clientX - start.x;
  const dy = event.clientY - start.y;
  if (start.mode === "move") {
    // 仿 Windows：允许窗口拖出屏幕边界，dock 图标仍可把它切回来
    bounds.x = start.left + dx;
    bounds.y = start.top + dy;
  } else {
    // 缩放同样不受屏幕右/下边缘钳制，避免窗口拖出后调整大小被压回最小尺寸
    bounds.width = Math.max(minWidth.value, start.width + dx);
    bounds.height = Math.max(minHeight.value, start.height + dy);
  }
});
function end(event: PointerEvent) {
  if (interaction.value?.pointerId === event.pointerId) interaction.value = null;
}

function requestClose() {
  if (closing.value) return;
  closing.value = true;
}

function onAfterLeave() {
  // 最小化也会触发 leave；只有关闭态才真正移除窗口
  if (closing.value) emit("close");
}

/** 窗口从底部 dock 图标「蹦出」：以图标中心为起点缩放展开，最小化时反向收回 */
const animated = computed(() => !sidePanel.value && !mobile.value && !maximized.value);

function playWindowAnimation(el: Element, entering: boolean, done: () => void) {
  if (!animated.value) {
    done();
    return;
  }
  const node = el as HTMLElement;
  // 打开时从来源图标蹦出（桌面图标 / dock 图标）；最小化统一收回 dock 图标
  const anchor = getAppAnchor(
    entering ? (props.window.source ?? "app") : "dock",
    props.window.appId,
  );
  const rect = node.getBoundingClientRect();
  const windowCenterX = rect.left + rect.width / 2;
  const windowCenterY = rect.top + rect.height / 2;
  const startX = anchor ? anchor.x - windowCenterX : 0;
  const startY = anchor ? anchor.y - windowCenterY : 80;
  const startScale = anchor ? Math.max(0.12, Math.min(0.35, anchor.size / rect.width)) : 0.35;

  const frames = [
    {
      transform: `translate(${entering ? startX : 0}px, ${entering ? startY : 0}px) scale(${entering ? startScale : 1})`,
      opacity: entering ? 0 : 1,
      borderRadius: "28px",
    },
    {
      transform: `translate(${entering ? 0 : startX}px, ${entering ? 0 : startY}px) scale(${entering ? 1 : startScale})`,
      opacity: entering ? 1 : 0,
      borderRadius: "28px",
    },
  ];
  const animation = node.animate(frames, {
    duration: entering ? 420 : 260,
    easing: entering ? "cubic-bezier(0.16, 1, 0.3, 1.06)" : "cubic-bezier(0.4, 0, 1, 1)",
    fill: "none",
  });
  animation.onfinish = done;
  animation.oncancel = done;
}
useEventListener(window, "pointerup", end);
useEventListener(window, "pointercancel", end);
watch(
  () => props.window.minimized,
  () => {
    interaction.value = null;
  },
);
</script>
<template>
  <Transition
    :css="false"
    appear
    @enter="(el, done) => playWindowAnimation(el, true, done)"
    @leave="(el, done) => playWindowAnimation(el, false, done)"
    @after-leave="onAfterLeave"
  >
    <section
      v-show="!props.window.minimized && !closing"
      data-app-window
      class="fixed flex flex-col overflow-hidden text-slate-800 shadow-2xl"
      :class="[
        (mobile && !sidePanel) || maximized ? '' : 'rounded-3xl',
        sidePanel ? 'border border-white/70 bg-white/55 backdrop-blur-2xl' : 'bg-white',
      ]"
      :style="windowStyle"
      :aria-label="apps[window.appId].name"
      @pointerdown="emit('focus')"
      @focusin="emit('focus')"
      @dragenter="emit('focus')"
      @dragover="emit('focus')"
    >
      <header
        class="flex h-14 shrink-0 touch-none items-center justify-between border-b border-slate-200 bg-slate-50"
        :class="[
          sidePanel ? 'pl-3' : 'pl-4',
          !mobile && !maximized && !sidePanel ? 'cursor-move' : '',
        ]"
        @pointerdown="begin($event, 'move')"
      >
        <div class="flex min-w-0 flex-1 items-center gap-2 pl-1">
          <span
            aria-hidden="true"
            class="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-lg"
            :style="{ background: apps[window.appId].color }"
          >
            <AppIcon :app-id="window.appId" glyph-class="h-4 w-4 text-white" />
          </span>
          <span class="block min-w-0 truncate text-sm font-semibold">{{
            apps[window.appId].name
          }}</span>
        </div>
        <div class="flex h-full shrink-0 items-stretch">
          <button
            type="button"
            class="w-11 text-lg text-slate-600 transition-colors hover:bg-slate-200"
            :aria-label="`最小化${apps[window.appId].name}`"
            @pointerdown.stop
            @click="emit('minimize')"
          >
            −
          </button>
          <button
            v-if="!mobile && !sidePanel"
            type="button"
            class="w-11 text-base text-slate-600 transition-colors hover:bg-slate-200"
            :aria-label="`${maximized ? '还原' : '最大化'}${apps[window.appId].name}`"
            @pointerdown.stop
            @click="maximized = !maximized"
          >
            {{ maximized ? "❐" : "□" }}
          </button>
          <button
            type="button"
            class="w-11 text-xl text-slate-600 transition-colors hover:bg-red-600 hover:text-white"
            :aria-label="`关闭${apps[window.appId].name}`"
            @pointerdown.stop
            @click="requestClose"
          >
            ×
          </button>
        </div>
      </header>
      <div
        v-if="window.appId === 'dnf-auction-calculator'"
        id="tool-header-actions"
        class="flex justify-end gap-2 px-4 pt-3"
      />
      <div class="min-h-0 flex-1" :class="sidePanel ? 'overflow-hidden' : 'overflow-auto'">
        <AppHost :window="window" :context="context" />
      </div>
      <!-- 弹窗宿主独立覆盖层：从状态栏下方开始，不遮挡 header，也不随内容滚动 -->
      <div class="pointer-events-none absolute inset-x-0 bottom-0 top-14 z-10">
        <FunctionGenView :view-id="window.appId" />
      </div>
      <div
        v-if="!mobile && !maximized && !sidePanel"
        class="absolute bottom-0 right-0 h-7 w-7 cursor-nwse-resize touch-none"
        aria-hidden="true"
        @pointerdown.stop="begin($event, 'resize')"
      >
        <span class="absolute bottom-2 right-2 h-3 w-3 border-b-2 border-r-2 border-slate-400" />
      </div>
    </section>
  </Transition>
</template>
