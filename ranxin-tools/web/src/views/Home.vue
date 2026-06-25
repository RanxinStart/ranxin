<script setup lang="ts">
import { getToolsList } from '@/registry/tools'
import { ArrowRight, Puzzle } from 'lucide-vue-next'
import GalgameDialog from '@/components/GalgameDialog.vue'

const tools = getToolsList()

// Hero 区开场台词
const openingLine = '此乃 Ranxin Dimension 之工具中枢。于此，效率之器皆备。请择所需，启程探索。'
</script>

<template>
  <div class="space-y-16">
    <!-- 型月 Hero 区：墨蓝渐变 + 金箔光晕 + 流光标题 -->
    <section
      class="relative h-[55vh] min-h-[420px] overflow-hidden flex items-center justify-center animate-fade-in"
      style="background: linear-gradient(135deg, #060814 0%, #0B1020 50%, #0F1428 100%);"
    >
      <!-- 中心金箔光晕（呼吸动效） -->
      <div
        class="w-80 h-80 rounded-full bg-gradient-to-br from-gold/25 via-azure/10 to-transparent blur-3xl moon-breathe"
      />

      <!-- 装饰性几何角线（型月仪式感） -->
      <div class="absolute top-10 right-10 w-40 h-40 opacity-40">
        <div class="absolute top-0 right-0 w-full h-[1px] bg-gold" />
        <div class="absolute top-0 right-0 w-[1px] h-full bg-gold" />
      </div>
      <div class="absolute bottom-10 left-10 w-40 h-40 opacity-40">
        <div class="absolute bottom-0 left-0 w-full h-[1px] bg-gold" />
        <div class="absolute bottom-0 left-0 w-[1px] h-full bg-gold" />
      </div>

      <!-- 中心标题层 -->
      <div class="absolute inset-0 flex flex-col items-center justify-center text-center px-6 z-10">
        <div class="font-hand text-2xl text-gold mb-4 tracking-[0.3em]">序章</div>
        <h2 class="font-serif text-5xl sm:text-6xl font-bold mb-5 gold-text">
          工具百宝箱
        </h2>
        <div class="w-24 h-[1px] bg-gradient-to-r from-transparent via-gold to-transparent mb-5" />
        <p class="font-sans text-base text-moon-dim max-w-xl tracking-wide leading-relaxed">
          Ranxin Dimension 统一工具平台 · 场景管理 · 数据转换
        </p>
      </div>

      <!-- 底部渐变遮罩 -->
      <div class="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-ink-deep to-transparent" />
    </section>

    <!-- 开场对话框 -->
    <div class="px-4">
      <GalgameDialog
        :text="openingLine"
        speaker="系统"
      />
    </div>

    <!-- 工具卡片网格：对话框化 + 金箔强调 -->
    <div class="space-y-6">
      <div class="flex items-center gap-4">
        <h3 class="font-serif text-2xl text-moon flex items-center gap-3">
          <span class="text-gold">◇</span>
          可用工具
        </h3>
        <div class="flex-1 gold-divider" />
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <router-link
          v-for="tool in tools"
          :key="tool.id"
          :to="'/tool/' + tool.id"
          class="group relative moon-dialog p-6 hover-lift overflow-hidden transition-all duration-300 hover:border-gold/40"
        >
          <!-- hover 金箔渐变光层 -->
          <div
            class="absolute inset-0 bg-gradient-to-br from-gold/8 to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
          />

          <div class="relative z-10 flex flex-col h-full">
            <!-- 工具图标：金箔方框 + 月白图标 -->
            <div
              class="w-12 h-12 flex items-center justify-center text-gold mb-5 group-hover:shadow-gold-glow transition-all"
              style="border: 1px solid var(--color-border-gold);"
            >
              <component :is="tool.icon || Puzzle" class="w-6 h-6" />
            </div>

            <!-- 工具名称：衬线 + 金箔 hover -->
            <h4 class="font-serif text-xl font-bold mb-2 text-moon group-hover:text-gold transition-colors tracking-wide">
              {{ tool.name }}
            </h4>
            <p class="font-sans text-sm text-moon-dim flex-1 mb-6 leading-relaxed">
              {{ tool.description }}
            </p>

            <!-- 进入入口：金箔强调 -->
            <div class="flex items-center text-sm font-serif text-gold tracking-wider">
              ◇ 进入工具
              <ArrowRight class="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </router-link>
      </div>
    </div>
  </div>
</template>
