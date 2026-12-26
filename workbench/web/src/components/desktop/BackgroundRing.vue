<script setup lang="ts">
import OrbitSpark from "./OrbitSpark.vue";

const rx = 792;
const ry = 348;

// 椭圆两端共用切线，后半圈从右向左，前半圈从左向右。
const near = { id: "sky-arc", start: Math.PI };
const far = { id: "sky-edge", start: 0 };

function point(angle: number, offset = 0) {
  const x = (rx + offset) * Math.cos(angle);
  const y = (ry + offset) * Math.sin(angle);
  return `${x.toFixed(1)} ${y.toFixed(1)}`;
}

function dust(half: typeof near, count: number, spread: number) {
  let seed = count;
  function random() {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  }
  let path = "";
  for (let i = 0; i < count; i++) {
    const t = random();
    path += `M${point(half.start - t * Math.PI, (random() - random()) * spread)}h0`;
  }
  return path;
}

const bands = [
  {
    ...near,
    haze: dust(near, 2100, 35),
    flecks: dust(near, 485, 15),
    embers: dust(near, 68, 22),
  },
  {
    ...far,
    haze: dust(far, 1280, 21),
    flecks: dust(far, 254, 9),
    embers: dust(far, 36, 12),
  },
];

function arcPath(band: typeof near) {
  return `M${point(band.start)} A${rx} ${ry} 0 0 0 ${point(band.start - Math.PI)}`;
}
</script>
<template>
  <!-- 静态星尘与高斯光晕独立成层，由浏览器缓存为纹理；动画层只重绘少量流光路径。 -->
  <div class="pointer-events-none absolute inset-0" aria-hidden="true">
    <svg
      aria-hidden="true"
      class="ring-layer text-[#7764a8] max-[939px]:opacity-40 dark:text-[#c4cfff]"
      viewBox="0 0 1600 900"
      fill="none"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="sky-ring" gradientUnits="userSpaceOnUse" x1="-800" x2="800">
          <stop stop-color="#859fea" stop-opacity=".5" />
          <stop offset=".16" stop-color="#c5a7ff" />
          <stop offset=".35" stop-color="#92b9ff" stop-opacity=".65" />
          <stop offset=".6" stop-color="#c6adff" stop-opacity=".25" />
          <stop offset=".84" stop-color="#9fb9ff" stop-opacity=".45" />
          <stop offset="1" stop-color="#e5c5f9" />
        </linearGradient>
        <filter id="sky-halo">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <path
          v-for="band in bands"
          :id="band.id"
          :key="band.id"
          pathLength="1920"
          :d="arcPath(band)"
        />
      </defs>
      <g transform="translate(800 450) rotate(-14)">
        <g v-for="band in bands" :key="band.id" :class="band.id">
          <g stroke="url(#sky-ring)">
            <g filter="url(#sky-halo)">
              <use v-if="band.id === near.id" href="#sky-arc" stroke-width="34" opacity=".065" />
              <use :href="`#${band.id}`" stroke-width="10" opacity=".16" />
            </g>
            <use :href="`#${band.id}`" stroke-width="1.2" opacity=".48" />
          </g>
          <g stroke-linecap="round" stroke="currentColor">
            <path :d="band.haze" opacity=".35" />
            <path :d="band.flecks" stroke-width="1.5" opacity=".58" />
            <g stroke-width="2" opacity=".77" class="stroke-[#b78b63] dark:stroke-[#ffdfbf]">
              <path :d="band.embers" />
            </g>
          </g>
        </g>
      </g>
    </svg>
    <svg
      aria-hidden="true"
      class="ring-layer text-[#7764a8] max-[939px]:opacity-40 dark:text-[#c4cfff]"
      viewBox="0 0 1600 900"
      fill="none"
      preserveAspectRatio="none"
    >
      <defs>
        <path
          v-for="band in bands"
          :id="`flow-${band.id}`"
          :key="band.id"
          pathLength="1920"
          :d="arcPath(band)"
        />
      </defs>
      <g transform="translate(800 450) rotate(-14)">
        <g v-for="band in bands" :key="band.id" :class="band.id">
          <g stroke-linecap="round" stroke="currentColor">
            <use :href="`#flow-${band.id}`" class="flow" y="-4" stroke-width="1.6" opacity=".68" />
            <use
              :href="`#flow-${band.id}`"
              class="flow inner"
              y="6"
              stroke-width="1.4"
              opacity=".55"
            />
            <use
              :href="`#flow-${band.id}`"
              class="flow warm stroke-[#b78b63] dark:stroke-[#ffdfbf]"
              y="2"
              stroke-width="2"
              opacity=".77"
            />
          </g>
        </g>
        <g class="hidden text-[#9584b4] @min-[940px]:block dark:text-[#d4ccff]">
          <OrbitSpark :transform="`translate(${point(2.4)}) scale(.58)`" style="--delay: -2.9s;" />
          <OrbitSpark :transform="`translate(${point(1.9)}) scale(.76)`" style="--delay: -0.3s;" />
          <OrbitSpark :transform="`translate(${point(0.34)}) scale(.68)`" style="--delay: -4.5s;" />
        </g>
      </g>
    </svg>
  </div>
</template>
<style scoped>
.ring-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  mask-image: radial-gradient(ellipse 29% 34% at 23% 34%, #0003 38%, #000 90%);
}
.sky-edge {
  opacity: 0.5;
}
@container (max-width: 1199px) {
  .sky-edge {
    opacity: 0.32;
  }
}
/* 零长线段配合圆头形成星点。各层间距之和均为 240，循环时无跳变。 */
.flow {
  stroke-dasharray: 0 27 0 8 0 57 0 41 0 64 0 13 0 30;
}
.inner {
  stroke-dasharray: 0 52 0 15 0 23 0 56 0 34 0 60;
}
.warm {
  stroke-dasharray: 0 76 0 29 0 94 0 41;
}
@media (prefers-reduced-motion: no-preference) {
  .flow {
    animation: stream 52s linear infinite;
  }
  .inner {
    animation-duration: 67s;
    animation-delay: -12s;
  }
  .warm {
    animation-duration: 40s;
    animation-delay: -23s;
  }
  .sky-edge .flow {
    animation-duration: 92s;
  }
}
@keyframes stream {
  to {
    stroke-dashoffset: -240;
  }
}
</style>
