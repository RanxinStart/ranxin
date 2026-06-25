<template>
  <header
    class="topbar fixed top-0 right-0 z-30 h-14 flex items-center justify-between px-5 backdrop-blur-[10px] max-lg:px-4 max-md:px-3 max-md:pl-14 min-[1920px]:px-6 min-[1920px]:h-16 min-[2560px]:px-8 min-[3840px]:px-10 min-[3840px]:h-[72px]"
  >
    <div class="text-sm text-[var(--color-text-primary)] flex items-center gap-2 max-md:text-[13px]">
      <RIcon :icon="NavigateOutline" :size="14" class="text-[var(--color-primary)] route-indicator" />
      {{ currentRouteTitle }}
    </div>
    <div class="text-xs text-[var(--color-text-muted)] hidden md:flex items-center gap-1">
      <RIcon :icon="TimeOutline" :size="14" class="text-[var(--color-text-muted)]" />
      {{ currentTime }}
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { getCurrentTime } from '@/utils/dayjs'
import RIcon from '@/components/RIcon.vue'
import { NavigateOutline, TimeOutline } from '@vicons/ionicons5'

const route = useRoute()

const currentRouteTitle = computed(() => {
  const titles: Record<string, string> = {
    '/memories': '记忆列表',
    '/api-keys': 'API密钥',
    '/status': '系统状态',
    '/guide': '使用指南',
    '/settings': '系统设置',
    '/login': '登录',
    '/dashboard': '仪表盘',
    '/project-knowledge': '项目知识库',
  }
  return titles[route.path] || '记忆宫殿'
})

const currentTime = ref('')

onMounted(() => {
  currentTime.value = getCurrentTime()
  setInterval(() => {
    currentTime.value = getCurrentTime()
  }, 60000)
})
</script>

<style scoped>
.topbar {
  left: var(--sidebar-width, 220px);
  background: var(--color-bg-input-dark);
  border-bottom: 1px solid var(--color-bg-pink-subtle);
}

@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.3; }
}

.route-indicator {
  animation: blink 2s ease-in-out infinite;
}

@media (max-width: 768px) {
  .topbar {
    left: 0;
  }
}
</style>
