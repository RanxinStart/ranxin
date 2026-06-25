<script setup lang="ts">
import { getToolsList } from '@/registry/tools'
import { ArrowRight, Puzzle } from 'lucide-vue-next'

const tools = getToolsList()
</script>

<template>
  <div class="space-y-8">
    <div class="text-center py-12">
      <h2 class="text-4xl sm:text-5xl font-extrabold tracking-tight mb-4">
        效率工具百宝箱
      </h2>
      <p class="text-lg text-gray-600 dark:text-gray-400 max-w-2xl mx-auto">
        Ranxin Dimension 统一工具平台，提供场景管理、数据转换等即用型工具。
      </p>
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      <router-link 
        v-for="tool in tools" 
        :key="tool.id" 
        :to="'/tool/' + tool.id"
        class="group relative bg-white dark:bg-gray-900 rounded-2xl p-6 border border-gray-100 dark:border-gray-800 hover-lift overflow-hidden"
      >
        <div class="absolute inset-0 bg-gradient-to-br from-primary-500/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
        
        <div class="relative z-10 flex flex-col h-full">
          <div class="w-12 h-12 rounded-xl bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center text-primary-600 dark:text-primary-400 mb-4">
            <component :is="tool.icon || Puzzle" class="w-6 h-6" />
          </div>
          
          <h3 class="text-xl font-bold mb-2 group-hover:text-primary-600 dark:group-hover:text-primary-400 transition-colors">
            {{ tool.name }}
          </h3>
          <p class="text-gray-600 dark:text-gray-400 flex-1 mb-6">
            {{ tool.description }}
          </p>
          
          <div class="flex items-center text-sm font-medium text-primary-600 dark:text-primary-400">
            打开工具
            <ArrowRight class="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
          </div>
        </div>
      </router-link>
    </div>
  </div>
</template>
