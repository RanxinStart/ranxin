<script setup lang="ts">
/**
 * 型月立绘式 Hero 区
 * - 墨蓝渐变背景 + 立绘居中
 * - 立绘呼吸动效（1.5% 幅度）
 * - 左下金箔流光主标题 + 月白副标题
 */
interface Props {
  /** 立绘图片 URL（可选，缺省时显示金箔光晕） */
  standee?: string
  /** 主标题 */
  title: string
  /** 副标题（可选） */
  subtitle?: string
  /** 章节序号（显示在手写体小标） */
  chapter?: string
  /** 高度类型：full 全屏 / card 卡片高度 */
  height?: 'full' | 'card'
}

const props = withDefaults(defineProps<Props>(), {
  standee: '',
  subtitle: '',
  chapter: '',
  height: 'full',
})
</script>

<template>
  <section
    class="relative overflow-hidden flex items-center justify-center"
    :class="height === 'full' ? 'h-screen' : 'h-[50vh] min-h-[400px]'"
    style="background: linear-gradient(135deg, #060814 0%, #0B1020 50%, #0F1428 100%);"
  >
    <!-- 立绘：居中 + 呼吸动效 -->
    <img
      v-if="standee"
      :src="standee"
      :alt="title"
      class="relative z-10 h-full w-auto object-contain moon-breathe"
      style="filter: drop-shadow(0 8px 32px rgba(0,0,0,0.6));"
    />

    <!-- 无立绘时：金箔光晕装饰 -->
    <div
      v-else
      class="w-72 h-72 rounded-full bg-gradient-to-br from-gold/20 via-azure/10 to-transparent blur-3xl moon-breathe"
    />

    <!-- 装饰性几何线条（型月风的仪式感） -->
    <div class="absolute top-8 right-8 w-32 h-32 opacity-30">
      <div class="absolute top-0 right-0 w-full h-[1px] bg-gold" />
      <div class="absolute top-0 right-0 w-[1px] h-full bg-gold" />
    </div>
    <div class="absolute bottom-8 left-8 w-32 h-32 opacity-30">
      <div class="absolute bottom-0 left-0 w-full h-[1px] bg-gold" />
      <div class="absolute bottom-0 left-0 w-[1px] h-full bg-gold" />
    </div>

    <!-- 文字层：绝对定位左下角 -->
    <div class="absolute bottom-12 left-12 z-20 max-w-2xl">
      <!-- 章节小标：手写体金箔 -->
      <div
        v-if="chapter"
        class="font-hand text-xl text-gold mb-3 tracking-widest animate-fade-in"
      >
        {{ chapter }}
      </div>
      <!-- 主标题：金箔流光 -->
      <h1 class="font-serif text-5xl sm:text-6xl font-bold mb-4 gold-text animate-fade-in">
        {{ title }}
      </h1>
      <!-- 副标题：月白 -->
      <p
        v-if="subtitle"
        class="font-sans text-base text-moon-dim tracking-wide animate-fade-in"
      >
        {{ subtitle }}
      </p>
    </div>

    <!-- 底部渐变遮罩，增强文字可读性 -->
    <div class="absolute bottom-0 left-0 right-0 h-40 bg-gradient-to-t from-ink-deep via-ink-deep/60 to-transparent" />
  </section>
</template>
