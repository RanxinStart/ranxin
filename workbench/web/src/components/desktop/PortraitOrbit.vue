<script setup lang="ts">
import OrbitSpark from "./OrbitSpark.vue";
</script>
<template>
  <svg viewBox="0 0 800 800" fill="none" aria-hidden="true" class="overflow-visible">
    <defs>
      <linearGradient id="orbit-rim" x1="0" y1="0" x2=".8" y2=".65">
        <stop stop-color="#d9c7ff" stop-opacity=".22" />
        <stop offset=".2" stop-color="#ffe2b4" stop-opacity=".72" />
        <stop offset=".46" stop-color="#cbdcff" stop-opacity=".33" />
        <stop offset=".83" stop-color="#ac9aef" stop-opacity=".06" />
        <stop offset="1" stop-color="#dfd7ff" stop-opacity=".28" />
      </linearGradient>
      <linearGradient id="orbit-trail">
        <stop stop-color="#bdccff" stop-opacity="0" />
        <stop offset="1" stop-color="#edf5ff" stop-opacity=".95" />
      </linearGradient>
      <radialGradient id="orbit-gold">
        <stop stop-color="#ffda99" stop-opacity=".6" />
        <stop offset=".32" stop-color="#ffda99" stop-opacity=".2" />
        <stop offset="1" stop-color="#ffda99" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="orbit-aura">
        <stop stop-color="#cfb9ff" stop-opacity=".65" />
        <stop offset=".32" stop-color="#cfb9ff" stop-opacity=".24" />
        <stop offset="1" stop-color="#cfb9ff" stop-opacity="0" />
      </radialGradient>
    </defs>
    <circle cx="400" cy="400" r="397" stroke="url(#orbit-rim)" stroke-width="1.3" />
    <circle
      cx="400"
      cy="400"
      r="366"
      class="fill-white/20 stroke-white/70 dark:fill-white/4 dark:stroke-white/15"
    />
    <path d="M26 474A381 381 0 0 1 196 78" stroke="url(#orbit-rim)" stroke-dasharray="1 7" />
    <g class="text-[#8b79b1] dark:text-[#d6dfff]">
      <OrbitSpark transform="translate(489 45) rotate(8)" style="--delay: -1.2s;" />
      <OrbitSpark transform="translate(505 49) scale(.42)" style="--delay: -0.5s;" />
      <OrbitSpark transform="translate(733 184) scale(.7)" style="--delay: -3.9s;" />
    </g>
    <g class="text-[#bd945a] dark:text-[#ffe2b5]">
      <OrbitSpark transform="translate(20 515) rotate(-9) scale(.85)" style="--delay: -5s;" />
      <OrbitSpark transform="translate(760 466) scale(.62)" style="--delay: -2.6s;" />
    </g>
    <g class="comet">
      <path d="M264 27A397 397 0 0 1 400 3" stroke="url(#orbit-trail)" stroke-width="1.6" />
      <circle cx="400" cy="3" r="12" fill="url(#orbit-aura)" />
      <circle cx="400" cy="3" r="2.5" fill="white" />
    </g>
    <g class="gold text-[#b78b47] dark:text-[#ffda99]">
      <circle cx="65" cy="187" r="2" fill="currentColor" />
      <circle cx="140" cy="100" r="3" stroke="currentColor" />
      <g transform="translate(100 140)">
        <g class="flare">
          <circle r="37" fill="url(#orbit-gold)" />
          <path d="M-10-10 10 10M-10 10 10-10" stroke="currentColor" stroke-opacity=".7" />
          <path
            d="M0-24C2-5 4-2 18 0C4 2 2 5 0 24C-2 5-4 2-18 0C-4-2-2-5 0-24Z"
            fill="currentColor"
          />
          <path d="M0-12 3 0 0 12-3 0Z" fill="#fffbed" />
        </g>
      </g>
    </g>
    <g class="violet text-[#8b6cbb] dark:text-[#cfb9ff]">
      <circle cx="58" cy="270" r="1.7" fill="currentColor" />
      <g transform="translate(79 224) rotate(12)">
        <g class="flare">
          <circle r="24" fill="url(#orbit-aura)" />
          <path d="M0-13Q2-2 11 0Q2 2 0 13Q-2 2-11 0Q-2-2 0-13Z" fill="currentColor" />
          <circle r="2.5" fill="#fcf8ff" />
          <path d="M12-14v8m-4-4h8" stroke="currentColor" stroke-linecap="round" />
        </g>
      </g>
    </g>
  </svg>
</template>
<style scoped>
.comet,
.gold,
.violet {
  transform-origin: center;
}
.flare {
  transform-box: fill-box;
  transform-origin: center;
}
@media (prefers-reduced-motion: no-preference) {
  .comet {
    animation: sweep 14s linear infinite;
  }
  .gold {
    animation: glide 6s ease-in-out -2s infinite alternate;
  }
  .violet {
    animation: glide 8s ease-in-out -4s infinite alternate-reverse;
  }
  .flare {
    animation: sparkle 3.6s ease-in-out infinite alternate;
  }
  .violet .flare {
    animation-duration: 2.8s;
    animation-delay: -2s;
  }
}
@keyframes glide {
  from {
    transform: rotate(-2deg);
  }
  to {
    transform: rotate(2deg);
  }
}
@keyframes sparkle {
  from {
    opacity: 0.76;
    transform: scale(0.83) rotate(-6deg);
  }
  to {
    opacity: 1;
    transform: scale(1.04) rotate(5deg);
  }
}
@keyframes sweep {
  0% {
    transform: rotate(-39deg);
    opacity: 0;
  }
  15%,
  72% {
    opacity: 0.88;
  }
  100% {
    transform: rotate(75deg);
    opacity: 0;
  }
}
</style>
