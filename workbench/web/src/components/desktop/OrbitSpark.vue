<template>
  <g>
    <g class="spark">
      <path d="M0-11Q1-1 8 0Q1 1 0 11Q-1 1-8 0Q-1-1 0-11Z" fill="currentColor" />
      <circle r="1.4" fill="#fffdf7" />
    </g>
  </g>
</template>
<style scoped>
.spark {
  opacity: 0.8;
  filter: drop-shadow(0 0 4px currentColor);
  transform-box: fill-box;
  transform-origin: center;
}
@media (prefers-reduced-motion: no-preference) {
  .spark {
    animation: glimmer 6s ease-in-out var(--delay, 0s) infinite;
  }
}
@keyframes glimmer {
  0%,
  70%,
  100% {
    opacity: 0.55;
    transform: scale(0.74);
  }
  32% {
    opacity: 0.98;
    transform: scale(1.05);
  }
}
</style>
