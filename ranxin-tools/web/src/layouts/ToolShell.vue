<script setup lang="ts">
import { useRoute } from 'vue-router'
import { Hammer } from 'lucide-vue-next'

const route = useRoute()
</script>

<template>
  <div class="min-h-screen flex flex-col relative overflow-x-hidden">
    <!-- 动态背景 (模拟呼吸感) -->
    <div class="fixed inset-0 z-0 bg-[url('/title-bg.png')] bg-cover bg-center animate-[sakura-pulse_8s_ease-in-out_infinite] scale-105 opacity-80" />
    
    <!-- 渐变遮罩层：下半部泛白，便于阅读 -->
    <div class="fixed inset-0 z-0 bg-overlay" />

    <!-- Navbar：固定于顶部，通透玻璃态 -->
    <header
      class="fixed top-0 left-0 right-0 z-50 transition-all duration-300"
      style="background: rgba(255, 255, 255, 0.5); backdrop-filter: blur(20px); border-bottom: 1px solid rgba(255, 255, 255, 0.6);"
    >
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <!-- Logo -->
        <router-link to="/" class="flex items-center gap-3 group">
          <div
            class="w-10 h-10 flex items-center justify-center text-sakura-deep bg-white rounded-xl shadow-sm group-hover:-translate-y-0.5 transition-transform duration-300"
          >
            <Hammer class="w-5 h-5" />
          </div>
          <h1 class="font-sans text-xl font-bold tracking-widest text-text-main group-hover:text-sakura-deep transition-colors">
            RANXIN TOOLS
          </h1>
        </router-link>

        <!-- 装饰性右侧 -->
        <div class="flex items-center gap-4 text-text-sub font-sans text-sm tracking-wide">
          <span>~ Workspace & Utilities ~</span>
        </div>
      </div>
    </header>

    <!-- Main Content (增加 pt-20 以免被固定 header 遮挡) -->
    <main class="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-10 relative z-10">
      <router-view v-slot="{ Component }">
        <transition name="page-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <!-- 底部签名 -->
    <footer class="py-6 text-center relative z-10">
      <div class="w-1/3 mx-auto h-px bg-gradient-to-r from-transparent via-sakura-light to-transparent mb-4" />
      <p class="font-sans text-sm text-text-sub tracking-widest uppercase">
        Ranxin Dimension · Tools
      </p>
    </footer>
  </div>
</template>

<style scoped>
/* Scoped styles can go here if needed */
</style>
