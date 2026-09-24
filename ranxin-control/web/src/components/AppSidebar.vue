<script setup lang="ts">
import { computed } from 'vue'
import {
  LayoutDashboard,
  FolderKanban,
  FileJson,
  Activity,
  ScanLine,
  ClipboardList,
  GitBranch,
  Container,
  KeyRound,
  LogOut,
  Users,
  ScrollText,
} from 'lucide-vue-next'
import { currentUser, logout } from '../auth'

interface MenuItem {
  path: string
  label: string
  icon: any
  /** 仅 super_admin 可见 */
  superAdminOnly?: boolean
}

interface MenuGroup {
  items: MenuItem[]
}

/** 全部菜单分组（含 super_admin 专属项，渲染时按角色过滤） */
const allMenuGroups: MenuGroup[] = [
  {
    items: [
      { path: '/dashboard', label: '仪表盘', icon: LayoutDashboard },
      { path: '/projects', label: '项目管理', icon: FolderKanban },
    ],
  },
  {
    items: [
      { path: '/config', label: '配置中心', icon: FileJson, superAdminOnly: true },
      { path: '/lifecycle', label: '生命周期', icon: Activity },
      { path: '/discovery', label: '服务发现', icon: ScanLine },
      { path: '/audit', label: '审计日志', icon: ClipboardList },
      { path: '/git', label: '分支管理', icon: GitBranch },
    ],
  },
  {
    items: [
      { path: '/users', label: '用户管理', icon: Users, superAdminOnly: true },
      { path: '/api-keys', label: 'API Key', icon: KeyRound, superAdminOnly: true },
      { path: '/login-logs', label: '登录日志', icon: ScrollText, superAdminOnly: true },
    ],
  },
]

/** 是否为超级管理员 */
const isSuperAdmin = computed(() => currentUser.value?.role === 'super_admin')

/** 按角色过滤后的菜单分组（剔除空分组） */
const menuGroups = computed<MenuGroup[]>(() => {
  return allMenuGroups
    .map(group => ({
      items: group.items.filter(item => !item.superAdminOnly || isSuperAdmin.value),
    }))
    .filter(group => group.items.length > 0)
})

/** 角色中文标签 */
function roleLabel(role?: string) {
  switch (role) {
    case 'super_admin': return '超级管理员'
    case 'admin': return '管理员'
    case 'viewer': return '只读用户'
    default: return '管理员'
  }
}
</script>

<template>
  <aside
    class="w-60 shrink-0 sticky top-0 h-screen flex flex-col border-r border-rx-border overflow-y-auto"
    style="background: var(--rx-panel);"
  >
    <!-- Logo -->
    <div class="flex items-center gap-3 px-4 py-4 border-b border-rx-border">
      <div class="w-8 h-8 flex items-center justify-center rounded-md bg-rx-primary">
        <Container class="w-4 h-4 text-white" />
      </div>
      <span class="text-sm font-semibold tracking-wide text-rx-text">RANXIN CONTROL</span>
    </div>

    <!-- Navigation -->
    <nav class="flex-1 py-3 px-2 flex flex-col">
      <template v-for="(group, groupIndex) in menuGroups" :key="groupIndex">
        <!-- 分组分隔线 -->
        <div v-if="groupIndex > 0" class="my-2 border-t border-rx-border" />
        <div class="flex flex-col gap-0.5">
          <RouterLink
            v-for="item in group.items"
            :key="item.path"
            :to="item.path"
            class="flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors duration-150 text-rx-text-secondary hover:bg-rx-panel-elevated hover:text-rx-text"
            active-class="text-rx-primary bg-rx-primary-muted"
          >
            <component :is="item.icon" class="w-4 h-4" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </div>
      </template>
    </nav>

    <!-- Divider -->
    <div class="mx-3 border-t border-rx-border" />

    <!-- User Info -->
    <div class="flex items-center gap-3 px-4 py-3">
      <div
        class="w-7 h-7 flex items-center justify-center text-xs font-semibold rounded-full bg-rx-panel-elevated text-rx-text-secondary"
      >
        {{ currentUser ? currentUser.username.charAt(0).toUpperCase() : 'A' }}
      </div>
      <div class="flex-1 min-w-0">
        <div class="text-xs font-medium truncate text-rx-text">{{ currentUser?.username || 'admin' }}</div>
        <div class="text-xs truncate text-rx-text-tertiary">{{ roleLabel(currentUser?.role) }}</div>
      </div>
      <button
        class="p-1.5 rounded-md transition-colors duration-150 text-rx-text-tertiary hover:bg-rx-panel-elevated"
        aria-label="退出登录"
        @click="logout"
      >
        <LogOut class="w-4 h-4" />
      </button>
    </div>
  </aside>
</template>

<style scoped>
/* 隐藏滚动条但保留滚动能力 */
aside::-webkit-scrollbar {
  display: none;
}
aside {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
</style>
