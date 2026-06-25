<script setup lang="ts">
import { useDark, useToggle } from '@vueuse/core'
import { Sun, Moon, Hammer } from 'lucide-vue-next'

const isDark = useDark()
const toggleDark = useToggle(isDark)
</script>

<template>
  <div class="min-h-screen flex flex-col app-root-bg">
    <!-- Navbar：墨蓝玻璃 + 金线分隔 -->
    <header
      class="sticky top-0 z-50"
      style="backdrop-filter: blur(16px); background: rgba(6, 8, 20, 0.8); border-bottom: 1px solid var(--color-border-moon);"
    >
      <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <!-- Logo：金箔菱形 + 衬线标题 -->
        <router-link to="/" class="flex items-center gap-3 group">
          <div
            class="w-10 h-10 flex items-center justify-center text-gold group-hover:shadow-gold-glow transition-all"
            style="border: 1px solid var(--color-gold); transform: rotate(45deg);"
          >
            <Hammer class="w-5 h-5" style="transform: rotate(-45deg);" />
          </div>
          <h1 class="font-serif text-xl font-bold tracking-[0.2em] text-moon group-hover:text-gold transition-colors">
            TOOLS DIMENSION
          </h1>
        </router-link>

        <!-- 右侧操作 -->
        <div class="flex items-center gap-4">
          <button
            @click="toggleDark()"
            class="p-2.5 cursor-pointer hover:text-gold transition-colors text-moon"
            style="border: 1px solid var(--color-border-moon);"
            :title="isDark ? '切换到明亮模式' : '切换到暗夜模式'"
          >
            <Sun v-if="isDark" class="w-5 h-5" />
            <Moon v-else class="w-5 h-5" />
          </button>
        </div>
      </div>

      <!-- 底部金线分隔 -->
      <div class="gold-divider" />
    </header>

    <!-- Main Content -->
    <main class="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <router-view v-slot="{ Component }">
        <transition name="page-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <!-- 底部：金线 + 手写体签名 -->
    <footer class="py-8 text-center">
      <div class="gold-divider mb-6" />
      <p class="font-hand text-sm text-moon-mute tracking-widest">
        Ranxin Dimension · 工具百宝箱
      </p>
    </footer>
  </div>
</template>

<style>
.app-root-bg {
  background:
    radial-gradient(ellipse at top, rgba(212, 175, 55, 0.04) 0%, transparent 50%),
    radial-gradient(ellipse at bottom, rgba(74, 111, 165, 0.04) 0%, transparent 50%),
    linear-gradient(180deg, var(--color-ink-deep) 0%, var(--color-ink-dark) 50%, var(--color-ink-deep) 100%);
}
</style>
