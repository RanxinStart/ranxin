<template>
  <div class="flex h-screen overflow-hidden">
    <!-- 侧边栏 -->
    <aside
      class="w-60 flex flex-col shrink-0"
      :style="{
        background: 'var(--bg-surface)',
        borderRight: '1px solid var(--border)',
        boxShadow: 'inset -1px 0 0 var(--border-accent)',
      }"
    >
      <!-- 品牌区 -->
      <div class="px-4 py-4" :style="{ borderBottom: '1px solid var(--border)' }">
        <div class="flex items-center gap-2">
          <span
            :style="{
              color: 'var(--accent-cyan)',
              fontSize: '20px',
              textShadow: '0 0 12px var(--glow-cyan)',
            }"
          >◈</span>
          <div>
            <h1
              class="text-base font-bold"
              :style="{
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-heading)',
                letterSpacing: '2px',
              }"
            >NeonDB</h1>
            <p
              class="text-[10px] mt-0.5"
              :style="{
                color: 'var(--text-muted)',
                fontFamily: 'var(--font-code)',
                letterSpacing: '1px',
              }"
            >RANXIN · 数据中枢</p>
          </div>
        </div>
      </div>

      <!-- 终端状态行 -->
      <div
        class="px-4 py-2 flex items-center gap-2 text-[10px]"
        :style="{
          borderBottom: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          fontFamily: 'var(--font-code)',
        }"
      >
        <span :style="{ color: 'var(--accent-green)' }">●</span>
        <span :style="{ color: 'var(--text-secondary)' }">SYSTEM ONLINE</span>
        <span class="ml-auto cyber-cursor" style="width: 6px; height: 10px"></span>
      </div>

      <!-- 菜单 -->
      <nav class="flex-1 py-3 overflow-y-auto">
        <div
          class="px-4 pb-2 text-[10px]"
          :style="{
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-heading)',
            letterSpacing: '2px',
          }"
        >
          // MODULES
        </div>
        <RouterLink
          v-for="item in menu"
          :key="item.path"
          :to="item.path"
          class="group relative flex items-center gap-3 px-4 py-2.5 text-sm transition-all"
          :style="{ fontFamily: 'var(--font-body)', color: 'var(--text-secondary)' }"
          active-class="cyber-menu-active"
        >
          <component
            :is="item.icon"
            class="w-4 h-4 shrink-0"
            :style="{ color: 'var(--text-muted)' }"
          />
          <span class="tracking-wide">{{ item.title }}</span>
        </RouterLink>
      </nav>

      <!-- 底部版本 -->
      <div
        class="px-4 py-3 text-[10px] flex items-center justify-between"
        :style="{
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-elevated)',
          fontFamily: 'var(--font-code)',
          color: 'var(--text-muted)',
        }"
      >
        <span>v2.77 · INTERNAL</span>
        <span :style="{ color: 'var(--accent-green)' }">⌐</span>
      </div>
    </aside>

    <!-- 主内容区 -->
    <main class="flex-1 overflow-auto relative">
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

<style scoped>
.cyber-menu-active {
  background: var(--glow-cyan) !important;
  color: var(--accent-cyan) !important;
  box-shadow: inset 3px 0 0 var(--accent-cyan), 0 0 12px var(--glow-cyan);
  text-shadow: 0 0 8px var(--glow-cyan);
}
.cyber-menu-active :deep(svg) {
  color: var(--accent-cyan) !important;
}
nav a:not(.cyber-menu-active):hover {
  background: var(--bg-hover);
  color: var(--accent-cyan);
}
nav a:not(.cyber-menu-active):hover :deep(svg) {
  color: var(--accent-cyan);
}
</style>
