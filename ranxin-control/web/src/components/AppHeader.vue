<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Menu } from 'lucide-vue-next'

interface PageMeta {
  title: string
  group: string
}

const route = useRoute()

const pageMeta = computed<PageMeta>(() => {
  const map: Record<string, PageMeta> = {
    '/dashboard': { title: '仪表盘', group: '总览' },
    '/projects': { title: '项目管理', group: '资产' },
    '/config': { title: '配置中心', group: '基础设施' },
    '/lifecycle': { title: '生命周期', group: '数据中心' },
    '/discovery': { title: '服务发现', group: '数据中心' },
    '/audit': { title: '审计日志', group: '治理' },
    '/git': { title: '分支管理', group: '版本控制' },
    '/users': { title: '用户管理', group: '治理' },
    '/login-logs': { title: '登录日志', group: '治理' },
  }
  return map[route.path] || { title: route.name?.toString() || '控制台', group: '控制台' }
})
</script>

<template>
  <header
    class="flex items-center justify-between px-6 py-3 border-b border-rx-border shrink-0"
    style="background: var(--rx-panel);"
  >
    <div class="flex items-center gap-3 min-w-0">
      <!-- 移动端菜单占位按钮 -->
      <button class="lg:hidden p-1.5 rounded-md text-rx-text-secondary" aria-label="菜单">
        <Menu class="w-5 h-5" />
      </button>
      <h1 class="text-lg font-semibold truncate text-rx-text">{{ pageMeta.title }}</h1>
      <span
        class="text-xs px-2 py-0.5 rounded-sm shrink-0"
        style="background: var(--rx-panel-elevated); color: var(--rx-text-tertiary);"
      >
        {{ pageMeta.group }}
      </span>
    </div>
    <div class="flex items-center gap-3 shrink-0">
      <span class="text-xs text-rx-text-tertiary">control.ranxin.cc</span>
      <span class="w-2 h-2 rounded-full bg-rx-success" />
    </div>
  </header>
</template>
