<script setup lang="ts">
import { useDevicePixelRatio, useElementSize } from "@vueuse/core";
import { ref, watchEffect } from "vue";

const canvas = ref<HTMLCanvasElement>();
const { width, height } = useElementSize(canvas);
const { pixelRatio } = useDevicePixelRatio();
const glints = ref<{ x: number; y: number; duration: number; delay: number; color: string }[]>([]);

// 按网格坐标取样，窗口缩放时已有星点保持原位。
function sample(x: number, y: number, seed: number) {
  const value = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return value - Math.floor(value);
}

watchEffect(() => {
  const surface = canvas.value;
  const ctx = surface?.getContext("2d");
  if (!surface || !ctx || !width.value || !height.value) return;
  const scale = Math.min(pixelRatio.value, 2);
  surface.width = Math.round(width.value * scale);
  surface.height = Math.round(height.value * scale);
  ctx.scale(scale, scale);
  const lights: typeof glints.value = [];

  // 远星密而暗，近星稀疏。高次幂让少数星核从背景中透出来。
  for (const step of [24, 49, 106]) {
    for (let row = 0; row * step < height.value; row++) {
      for (let col = 0; col * step < width.value; col++) {
        const x = (col + sample(col, row, step)) * step;
        const y = (row + sample(col, row, step + 1)) * step;
        const power = sample(col, row, step + 2) ** 8;
        const tint = sample(col, row, step + 3);
        const color = tint < 0.18 ? "#ffdfbf" : tint < 0.6 ? "#bbd5ff" : "#eef3ff";
        if (step === 106 && power > 0.16) {
          const duration = 5 + sample(col, row, step + 4) * 5;
          lights.push({ x, y, color, duration, delay: -power * 12 });
          continue;
        }
        ctx.globalAlpha = 0.13 + power * 0.79;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 0.32 + step * 0.005 + power * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  glints.value = lights;
});
</script>
<template>
  <div class="night-sky absolute inset-0 hidden overflow-hidden dark:block">
    <div class="nebula absolute -inset-[10%]" />
    <canvas ref="canvas" class="absolute inset-0 size-full" />
    <span
      v-for="light in glints"
      :key="`${light.x},${light.y}`"
      class="glint absolute size-[3px] rounded-full bg-current"
      :style="{
        left: `${light.x}px`,
        top: `${light.y}px`,
        color: light.color,
        animationDuration: `${light.duration}s`,
        animationDelay: `${light.delay}s`,
      }"
    />
  </div>
</template>
<style scoped>
.night-sky {
  mask-image: radial-gradient(ellipse at center, #0003 40%, #000b);
}
@container (min-width: 940px) {
  .night-sky {
    mask-image: radial-gradient(ellipse 32% 62% at 28% 54%, #0002 48%, #000 100%);
  }
}
.nebula {
  background:
    radial-gradient(ellipse 36% 22% at 55% 41%, #639bff30, transparent),
    radial-gradient(ellipse 28% 23% at 78% 35%, #ed89c628, transparent);
  mask: url("./nebula.svg") center / 100% 100%;
  transform: rotate(-12deg);
}
.glint {
  opacity: 0.68;
  box-shadow:
    0 0 4px currentColor,
    0 0 10px currentColor;
}
@media (prefers-reduced-motion: no-preference) {
  .glint {
    animation: twinkle ease-in-out infinite;
  }
  .nebula {
    animation: drift 38s ease-in-out infinite alternate;
  }
}
@keyframes twinkle {
  0%,
  100% {
    opacity: 0.51;
  }
  36% {
    opacity: 0.86;
  }
  66% {
    opacity: 0.62;
  }
  79% {
    opacity: 0.72;
  }
}
@keyframes drift {
  to {
    transform: translate(2%, -1%) rotate(-14deg);
  }
}
</style>
