<template>
  <header class="topbar">
    <div class="topbar__left">
      <button type="button" class="topbar__menu" aria-label="打开导航" @click="mobileNavOpen = true">
        <RIcon :icon="MenuOutline" :size="17" />
      </button>
      <span class="label-caps topbar__section">{{ current?.en || 'Memory' }}</span>
      <span class="topbar__divider" aria-hidden="true" />
      <span class="topbar__crumb">{{ current?.label || '记忆宫殿' }}</span>
    </div>

    <div class="topbar__right">
      <span class="topbar__time">{{ now }}</span>
      <span class="topbar__pulse" aria-hidden="true" />
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import RIcon from '@/components/RIcon.vue'
import { MenuOutline } from '@vicons/ionicons5'
import { getCurrentTime } from '@/utils/dayjs'
import { currentNav, mobileNavOpen } from './navigation'

const route = useRoute()
const current = computed(() => currentNav(route.path))

const now = ref(getCurrentTime())
let timer: number | undefined

onMounted(() => {
  timer = window.setInterval(() => {
    now.value = getCurrentTime()
  }, 30000)
})

onUnmounted(() => {
  if (timer) window.clearInterval(timer)
})
</script>

<style scoped>
.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 54px;
  padding: 0 32px;
  border-bottom: 1px solid var(--line-1);
  background: rgba(10, 14, 27, 0.78);
  backdrop-filter: blur(12px);
}

.topbar__left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.topbar__menu {
  display: none;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  margin-left: -6px;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--fg-2);
  cursor: pointer;
}

.topbar__section {
  font-size: 9.5px;
  color: var(--fg-4);
}

.topbar__divider {
  width: 1px;
  height: 10px;
  background: var(--line-2);
}

.topbar__crumb {
  font-size: 12.5px;
  color: var(--fg-2);
  letter-spacing: 0.02em;
}

.topbar__right {
  display: flex;
  align-items: center;
  gap: 9px;
  flex-shrink: 0;
}

.topbar__time {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--fg-4);
}

.topbar__pulse {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--sakura);
  box-shadow: 0 0 8px rgba(var(--sakura-rgb) / 0.7);
  animation: breathe 3.2s var(--ease-in-out) infinite;
}

@keyframes breathe {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}

@media (max-width: 1023px) {
  .topbar {
    padding: 0 18px;
  }

  .topbar__menu {
    display: inline-flex;
  }
}

@media (max-width: 520px) {
  .topbar__time {
    display: none;
  }
}
</style>
