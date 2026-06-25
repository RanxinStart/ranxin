<script setup lang="ts">
import { getToolsList } from '@/registry/tools'
import { ArrowRight, Puzzle } from 'lucide-vue-next'

const tools = getToolsList()
</script>

<template>
  <div class="space-y-16">
    <!-- Hero 区：清新明亮 + 标题动画 -->
    <section class="relative h-[40vh] min-h-[320px] flex items-center justify-center animate-fade-in rounded-3xl overflow-hidden glass-card">
      
      <!-- 内部动态光晕 -->
      <div class="absolute inset-0 bg-gradient-to-tr from-sakura-light/30 via-transparent to-sky-light/20 z-0 animate-pulse-slow" />
      
      <!-- 中心标题层 -->
      <div class="relative z-10 flex flex-col items-center justify-center text-center px-6">
        <h1 class="text-5xl md:text-6xl font-sans font-bold sakura-text drop-shadow-sm mb-4 tracking-wide">
          Efficiency Hub
        </h1>
        <p class="text-text-sub tracking-[0.3em] text-lg font-light uppercase">
          Unified Tool Platform
        </p>
      </div>
    </section>

    <!-- 工具卡片网格：通透玻璃态 + 悬浮动效 -->
    <div class="space-y-6">
      <div class="flex items-center gap-4 px-4">
        <h3 class="font-sans text-xl font-bold text-text-main flex items-center gap-3">
          <span class="text-sakura-deep">✦</span>
          可用工具
        </h3>
        <div class="flex-1 h-px bg-gradient-to-r from-sakura-deep/40 to-transparent" />
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 px-4">
        <router-link
          v-for="tool in tools"
          :key="tool.id"
          :to="'/tool/' + tool.id"
          class="group glass-card p-6 flex flex-col h-full relative overflow-hidden"
        >
          <!-- hover 光晕 -->
          <div
            class="absolute inset-0 bg-white/20 translate-x-[-100%] group-hover:translate-x-0 transition-transform duration-700 ease-in-out z-0"
          />

          <div class="relative z-10 flex flex-col h-full">
            <!-- 工具图标：粉色圆形背景 -->
            <div
              class="w-12 h-12 rounded-xl flex items-center justify-center bg-sakura-light/40 text-sakura-deep mb-5 group-hover:bg-sakura-deep group-hover:text-white transition-colors duration-300 shadow-sm"
            >
              <component :is="tool.icon || Puzzle" class="w-6 h-6" />
            </div>

            <!-- 工具名称 -->
            <h4 class="font-sans text-lg font-bold mb-2 text-text-main group-hover:text-sakura-deep transition-colors tracking-wide">
              {{ tool.name }}
            </h4>
            <p class="font-sans text-sm text-text-sub flex-1 mb-6 leading-relaxed">
              {{ tool.description }}
            </p>

            <!-- 进入入口：粉色强调 -->
            <div class="flex items-center text-sm font-bold text-sakura-deep tracking-wider group-hover:translate-x-2 transition-transform duration-300">
              Open Tool
              <ArrowRight class="w-4 h-4 ml-2" />
            </div>
          </div>
        </router-link>
      </div>
    </div>
  </div>
</template>
