<script setup lang="ts">
import { caseImageUrl, type ReferenceCase } from "@shared/reference-cases";

defineProps<{ item: ReferenceCase }>();
</script>
<template>
  <div class="case-thumbnail" aria-hidden="true">
    <img
      v-if="item.render.kind === 'images'"
      :src="caseImageUrl(item.render.images[0]!)"
      alt=""
      loading="lazy"
    >
    <svg v-else viewBox="0 0 240 132" fill="none" aria-hidden="true">
      <g v-if="item.render.demo === 'layout'">
        <rect
          x="12"
          y="12"
          width="216"
          height="108"
          rx="9"
          fill="var(--color-paper)"
          stroke="var(--color-line)"
        />
        <rect x="20" y="20" width="127" height="92" rx="5" fill="#27313b" />
        <path d="M27 96 68 49l23 29 18-20 30 38" stroke="#b3c9db" stroke-width="2" />
        <circle cx="111" cy="44" r="9" fill="#d6b267" />
        <rect
          v-for="n in 3"
          :key="n"
          x="155"
          :y="20 + (n - 1) * 32"
          width="65"
          height="27"
          rx="4"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
        <path
          d="M163 29h35m-35 7h45m-45 25h35m-35 7h45m-45 25h35m-35 7h45"
          stroke="#b99552"
          stroke-width="2"
        />
      </g>
      <g v-else-if="item.render.demo === 'automation'">
        <rect
          x="15"
          y="12"
          width="210"
          height="108"
          rx="8"
          fill="var(--color-paper)"
          stroke="var(--color-line)"
        />
        <rect x="24" y="21" width="62" height="16" rx="5" fill="#a28655" opacity=".6" />
        <rect
          x="88"
          y="21"
          width="62"
          height="16"
          rx="5"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
        <path
          d="M27 49h86M27 62h145M27 75h103"
          stroke="#6c9a8c"
          stroke-width="4"
          stroke-linecap="round"
        />
        <rect x="24" y="88" width="192" height="23" rx="5" fill="#253330" />
        <path d="M34 100h90" stroke="#9ec5ae" stroke-width="2" />
      </g>
      <g v-else-if="item.render.demo === 'button-drag'">
        <rect
          x="19"
          y="50"
          width="51"
          height="32"
          rx="8"
          stroke="var(--color-line)"
          fill="var(--color-surface)"
        />
        <rect
          x="76"
          y="50"
          width="144"
          height="32"
          rx="16"
          fill="var(--color-paper)"
          stroke="var(--color-accent)"
        />
        <path d="M92 66h112" stroke="var(--color-ink-soft)" stroke-width="2" />
        <circle
          v-for="n in 5"
          :key="n"
          :cx="92 + (n - 1) * 28"
          cy="66"
          :r="n === 3 ? 9 : 3"
          fill="var(--color-accent)"
        />
      </g>
      <g v-else>
        <path
          d="M60 67 C90 67 80 36 112 36 M60 67C90 67 80 95 112 95 M149 36C171 36 162 21 181 21 M149 36C171 36 162 51 181 51"
          stroke="var(--color-ink-soft)"
          stroke-width="1.6"
        />
        <rect
          x="16"
          y="56"
          width="44"
          height="22"
          rx="6"
          fill="var(--color-surface)"
          stroke="var(--color-accent)"
        />
        <rect
          x="112"
          y="24"
          width="37"
          height="24"
          rx="5"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
        <rect
          x="112"
          y="83"
          width="37"
          height="24"
          rx="5"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
        <rect
          x="174"
          y="9"
          width="52"
          height="58"
          rx="7"
          fill="var(--color-paper)"
          stroke="var(--color-line)"
        />
        <rect
          x="181"
          y="14"
          width="36"
          height="16"
          rx="4"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
        <rect
          x="181"
          y="40"
          width="36"
          height="16"
          rx="4"
          fill="var(--color-surface)"
          stroke="var(--color-line)"
        />
      </g>
    </svg>
  </div>
</template>
<style scoped>
.case-thumbnail {
  aspect-ratio: 1.8;
  display: grid;
  place-items: center;
  background: var(--color-paper);
  overflow: hidden;
}
.case-thumbnail img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.case-thumbnail svg {
  width: 100%;
  height: 100%;
  max-height: 140px;
}
</style>
