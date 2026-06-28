<script setup lang="ts">
import { LayoutDashboard, FolderKanban, FileJson, Activity, ScanLine, ClipboardList, GitBranch } from 'lucide-vue-next'

const menu = [
  { path: '/dashboard', label: '仪表盘', icon: LayoutDashboard },
  { path: '/projects', label: '项目管理', icon: FolderKanban },
  { path: '/config', label: '配置中心', icon: FileJson },
  { path: '/lifecycle', label: '生命周期', icon: Activity },
  { path: '/discovery', label: '服务发现', icon: ScanLine },
  { path: '/audit', label: '审计日志', icon: ClipboardList },
  { path: '/git', label: '分支管理', icon: GitBranch },
]
</script>

<template>
  <aside class="w-56 min-h-[calc(100vh-4rem)] bg-rx-panel border-r border-rx-border p-4">
    <nav class="space-y-1">
      <RouterLink
        v-for="item in menu"
        :key="item.path"
        :to="item.path"
        class="flex items-center gap-3 px-4 py-2.5 rounded-lg text-rx-muted hover:text-rx-text hover:bg-white/5 transition-colors"
        active-class="text-rx-primary bg-rx-primary/10"
      >
        <component :is="item.icon" class="w-5 h-5" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </aside>
</template>
