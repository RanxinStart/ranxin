<template>
  <div class="flex flex-col gap-6 w-full">
    <!-- 标题栏 -->
    <div class="flex items-center gap-3 px-1">
      <h2 class="text-xl font-medium text-[var(--color-text-primary)] flex items-center gap-2 m-0">
        <RIcon :icon="SpeedometerOutline" :size="20" class="text-[var(--color-primary)]" />
        系统仪表盘
      </h2>
    </div>

    <!-- 统计卡片网格 -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <!-- 记忆总数 -->
      <div 
        class="relative group overflow-hidden p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] transition-all duration-300 hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_rgba(255,143,163,0.15)]"
      >
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-xl bg-[rgba(255,143,163,0.1)] flex items-center justify-center text-[var(--color-primary)] group-hover:scale-110 transition-transform duration-300">
              <RIcon :icon="BulbOutline" :size="20" />
            </div>
            <div>
              <p class="text-xs text-[var(--color-text-muted)] font-medium m-0">总记忆数</p>
              <h4 class="text-sm text-[var(--color-text-primary)] font-semibold m-0 mt-0.5">Total Memories</h4>
            </div>
          </div>
        </div>
        <div class="flex items-baseline gap-2">
          <p class="text-3xl font-bold bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] bg-clip-text text-transparent m-0 font-mono">
            {{ totalMemories }}
          </p>
          <span class="text-xs text-[var(--color-text-muted)]">条记录</span>
        </div>
        <!-- 装饰发光条 -->
        <div class="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[var(--color-primary)] to-[var(--color-secondary)] opacity-30 group-hover:opacity-100 transition-opacity duration-300"></div>
      </div>

      <!-- 项目总数 -->
      <div 
        class="relative group overflow-hidden p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[rgba(147,112,219,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] transition-all duration-300 hover:border-[var(--color-secondary)] hover:shadow-[0_0_15px_rgba(147,112,219,0.15)]"
      >
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-xl bg-[rgba(147,112,219,0.1)] flex items-center justify-center text-[var(--color-secondary)] group-hover:scale-110 transition-transform duration-300">
              <RIcon :icon="FolderOpenOutline" :size="20" />
            </div>
            <div>
              <p class="text-xs text-[var(--color-text-muted)] font-medium m-0">活跃项目数</p>
              <h4 class="text-sm text-[var(--color-text-primary)] font-semibold m-0 mt-0.5">Active Projects</h4>
            </div>
          </div>
        </div>
        <div class="flex items-baseline gap-2">
          <p class="text-3xl font-bold bg-gradient-to-r from-[var(--color-secondary)] to-[#d4a5ff] bg-clip-text text-transparent m-0 font-mono">
            {{ totalProjects }}
          </p>
          <span class="text-xs text-[var(--color-text-muted)]">个项目</span>
        </div>
        <div class="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-[var(--color-secondary)] to-[#d4a5ff] opacity-30 group-hover:opacity-100 transition-opacity duration-300"></div>
      </div>

      <!-- 密钥总数 -->
      <div 
        class="relative group overflow-hidden p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[rgba(80,200,120,0.25)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] transition-all duration-300 hover:border-emerald-400 hover:shadow-[0_0_15px_rgba(52,211,153,0.15)]"
      >
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-10 h-10 rounded-xl bg-[rgba(52,211,153,0.1)] flex items-center justify-center text-emerald-400 group-hover:scale-110 transition-transform duration-300">
              <RIcon :icon="KeyOutline" :size="20" />
            </div>
            <div>
              <p class="text-xs text-[var(--color-text-muted)] font-medium m-0">API 凭证数</p>
              <h4 class="text-sm text-[var(--color-text-primary)] font-semibold m-0 mt-0.5">API Keys</h4>
            </div>
          </div>
        </div>
        <div class="flex items-baseline gap-2">
          <p class="text-3xl font-bold bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent m-0 font-mono">
            {{ totalKeys }}
          </p>
          <span class="text-xs text-[var(--color-text-muted)]">个密钥</span>
        </div>
        <div class="absolute bottom-0 left-0 right-0 h-[2px] bg-gradient-to-r from-emerald-400 to-teal-300 opacity-30 group-hover:opacity-100 transition-opacity duration-300"></div>
      </div>
    </div>

    <!-- 快捷导航与系统介绍 -->
    <div class="p-5 min-[1920px]:p-6 bg-[var(--color-bg-card)] border border-[var(--color-border-pink)] rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.3)] flex flex-col gap-5">
      <div class="flex items-center gap-2.5 border-b border-b-[rgba(255,143,163,0.1)] pb-3">
        <RIcon :icon="RocketOutline" :size="18" class="text-[var(--color-primary)]" />
        <h3 class="text-base font-semibold text-[var(--color-text-primary)] m-0">快速开始与管理</h3>
      </div>
      <p class="text-sm leading-[1.7] text-[var(--color-text-muted)] m-0">
        欢迎使用 <b>ranxin-agent-memory</b> 长期记忆系统。在这里您可以高效地管理 AI Agent 的知识底座与长效记忆资产。本系统基于优秀的 MCP (Model Context Protocol) 协议，让您可以通过简单的配置快速赋予客户端高级知识推理能力。
      </p>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
        <router-link 
          to="/guide" 
          class="flex items-center justify-between p-4 bg-[var(--color-bg-input-dark)] border border-[rgba(255,143,163,0.1)] hover:border-[var(--color-primary)] rounded-xl transition-all duration-300 group cursor-pointer text-decoration-none"
        >
          <div class="flex items-center gap-3">
            <div class="w-8 h-8 rounded-lg bg-[rgba(255,143,163,0.1)] flex items-center justify-center text-[var(--color-primary)]">
              <RIcon :icon="DocumentTextOutline" :size="16" />
            </div>
            <div>
              <h4 class="text-sm text-[var(--color-text-primary)] font-medium m-0 group-hover:text-[var(--color-primary)] transition-colors duration-200">接入使用指南</h4>
              <p class="text-xs text-[var(--color-text-muted)] m-0 mt-1">查看如何快速在 Cursor/Trae 中接入 MCP</p>
            </div>
          </div>
          <RIcon :icon="ChevronForwardOutline" :size="16" class="text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] group-hover:translate-x-1 transition-all duration-300" />
        </router-link>

        <router-link 
          to="/memories" 
          class="flex items-center justify-between p-4 bg-[var(--color-bg-input-dark)] border border-[rgba(147,112,219,0.1)] hover:border-[var(--color-secondary)] rounded-xl transition-all duration-300 group cursor-pointer text-decoration-none"
        >
          <div class="flex items-center gap-3">
            <div class="w-8 h-8 rounded-lg bg-[rgba(147,112,219,0.1)] flex items-center justify-center text-[var(--color-secondary)]">
              <RIcon :icon="BulbOutline" :size="16" />
            </div>
            <div>
              <h4 class="text-sm text-[var(--color-text-primary)] font-medium m-0 group-hover:text-[var(--color-secondary)] transition-colors duration-200">去记忆池管理</h4>
              <p class="text-xs text-[var(--color-text-muted)] m-0 mt-1">查看、搜索、导出或过滤您的所有记忆碎片</p>
            </div>
          </div>
          <RIcon :icon="ChevronForwardOutline" :size="16" class="text-[var(--color-text-muted)] group-hover:text-[var(--color-secondary)] group-hover:translate-x-1 transition-all duration-300" />
        </router-link>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { healthApi, projectApi, authApi } from '@/api'
import RIcon from '@/components/RIcon.vue'
import { 
  SpeedometerOutline, 
  BulbOutline, 
  FolderOpenOutline, 
  KeyOutline, 
  RocketOutline, 
  DocumentTextOutline, 
  ChevronForwardOutline 
} from '@vicons/ionicons5'

const totalMemories = ref(0)
const totalProjects = ref(0)
const totalKeys = ref(0)

onMounted(async () => {
  // 并发拉取数据
  try {
    const [healthRes, projectRes, keysRes] = await Promise.allSettled([
      healthApi.check(),
      projectApi.listProjects(),
      authApi.listKeys()
    ])

    if (healthRes.status === 'fulfilled') {
      totalMemories.value = healthRes.value.data.memories_count || 0
    }
    if (projectRes.status === 'fulfilled') {
      totalProjects.value = projectRes.value.data.list?.length || 0
    }
    if (keysRes.status === 'fulfilled') {
      totalKeys.value = keysRes.value.data?.length || 0
    }
  } catch (e) {
    console.error('Failed to load stats:', e)
  }
})
</script>