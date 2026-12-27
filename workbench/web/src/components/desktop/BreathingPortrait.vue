<script setup lang="ts">
import type { DesktopPortraitId } from "@shared/preferences";
import {
  useDevicePixelRatio,
  useDocumentVisibility,
  useElementSize,
  usePreferredReducedMotion,
  useRafFn,
} from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { portraits } from "./desktopPortraits";
import { createPortraitBreath } from "./portraitBreath";

const props = defineProps<{ portrait: DesktopPortraitId }>();
defineEmits<{ error: [] }>();
const image = ref<HTMLImageElement>();
const canvas = ref<HTMLCanvasElement>();
const loaded = ref(false);
const lost = ref(false);
const animated = ref(false);
const visibility = useDocumentVisibility();
const motion = usePreferredReducedMotion();
const { width, height } = useElementSize(canvas);
const { pixelRatio } = useDevicePixelRatio();
const enabled = computed(
  () =>
    loaded.value &&
    !lost.value &&
    motion.value !== "reduce" &&
    visibility.value === "visible" &&
    width.value > 0 &&
    height.value > 0,
);

let renderer: ReturnType<typeof createPortraitBreath>;
let seconds = 0;
const { resume, pause } = useRafFn(
  ({ delta }) => {
    seconds += Math.min(delta, 100) / 1000;
    renderer?.draw(seconds);
  },
  { immediate: false, fpsLimit: 30 },
);

watch(enabled, (active, _, onCleanup) => {
  if (!active || !canvas.value || !image.value) return;
  renderer = createPortraitBreath(canvas.value, image.value, props.portrait);
  if (!renderer) return;
  renderer.draw(seconds);
  animated.value = true;
  resume();
  onCleanup(() => {
    pause();
    animated.value = false;
    renderer?.dispose();
    renderer = undefined;
  });
});

watch([width, height, pixelRatio], () => {
  const surface = canvas.value;
  if (!surface || !width.value || !height.value) return;
  const scale = Math.min(pixelRatio.value, 2);
  surface.width = Math.round(width.value * scale);
  surface.height = Math.round(height.value * scale);
  renderer?.draw(seconds);
});
</script>
<template>
  <div class="absolute inset-0 drop-shadow-[0_14px_35px_rgba(80,68,122,.12)] dark:brightness-85">
    <img
      v-show="!animated"
      ref="image"
      :src="portraits[portrait].src"
      alt=""
      draggable="false"
      fetchpriority="high"
      class="absolute inset-0 size-full"
      @load="loaded = true"
      @error="$emit('error')"
    >
    <canvas
      ref="canvas"
      class="absolute inset-0 size-full"
      :class="{ invisible: !animated }"
      @webglcontextlost.prevent="lost = true"
      @webglcontextrestored="lost = false"
    />
  </div>
</template>
