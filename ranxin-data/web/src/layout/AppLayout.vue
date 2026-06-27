<template>
  <div class="flex h-screen bg-gray-50">
    <!-- 侧边栏 -->
    <aside class="w-56 bg-gray-900 text-gray-300 flex flex-col">
      <div class="p-4 border-b border-gray-800">
        <h1 class="text-lg font-bold text-white">Ranxin DB-Admin</h1>
        <p class="text-xs text-gray-500 mt-1">数据库管理中心</p>
      </div>
      <nav class="flex-1 py-2">
        <RouterLink
          v-for="item in menu"
          :key="item.path"
          :to="item.path"
          class="flex items-center px-4 py-2 text-sm hover:bg-gray-800 transition-colors"
          active-class="bg-gray-800 text-white border-l-2 border-blue-500"
        >
          <component :is="item.icon" class="w-4 h-4 mr-3" />
          {{ item.title }}
        </RouterLink>
      </nav>
      <div class="p-4 border-t border-gray-800 text-xs text-gray-600">
        v0.1.0 · 内部系统
      </div>
    </aside>

    <!-- 主内容区 -->
    <main class="flex-1 overflow-auto">
      <RouterView />
    </main>
  </div>
</template>

<script setup lang="ts">
import { Database, Terminal, Download, Upload, Shield } from 'lucide-vue-next'

const menu = [
  { path: '/asset-center', title: '资产中心', icon: Database },
  { path: '/query', title: 'SQL 终端', icon: Terminal },
  { path: '/exports', title: '导出中心', icon: Download },
  { path: '/imports', title: '导入中心', icon: Upload },
  { path: '/audits', title: '审计日志', icon: Shield },
]
</script>
