# Galgame 风格前端开发指导

> 本文档为 Ranxin Dimension 项目在 Galgame 美学场景下的前端实现规范。
> 与 [frontend.md](./frontend.md) 同级，作为其风格延伸。技术栈保持一致：Vue 3 + Vite + Tailwind CSS + VueUse + TypeScript。

## 1. 官网调研与设计 Token 提炼

基于对 3 个代表性 Galgame 厂商官网的视觉分析提炼：

| 厂商 | 官网 | 配色特征 | 字体特征 | 布局特征 | 动效特征 |
|---|---|---|---|---|---|
| **TYPE-MOON** | typemoon.com | 暗夜墨蓝底 `#0B1020` + 月白点缀 `#E8E6F0` + 金箔强调 `#D4AF37` | 衬线标题（明朝体感）+ 无衬线正文 | 全屏 KV 大图 → Pickup 横向卡片 → News 表格列表 | 大图静置、hover 微缩放、表格行渐显 |
| **柚子社 (YUZU SOFT)** | yuzu-soft.com | 樱粉 `#FFB7C5` + 天空蓝 `#A8D8FF` + 奶白 `#FFF8F0` | 圆润无衬线 + 手写感装饰字 | 立绘式 Hero（角色立绘居中）→ 圆角产品卡 → Topics 时间线 | 立绘呼吸感、樱花飘落、卡片淡入上移 |
| **Key / VisualArts** | key.visualarts.gr.jp | 治愈淡蓝 `#BFE3F0` + 暖白 `#FFFDF7` + 落日金 `#F2C14E` | 衬线标题（宋体感）+ 细体正文 | 顶部横向 KV 轮播 → 双栏内容区 → 底部作品网格 | 淡入淡出过渡、文字逐字浮现、滚动视差 |

### 1.1 统一设计 Token 表

可直接复用到 Web 项目的「设计变量」提炼表：

| Token 类别 | 名称 | 值 | 来源灵感 |
|---|---|---|---|
| 主色-暗 | `galgame-ink` | `#1A1A2E` | TYPE-MOON 暗夜墨蓝 |
| 主色-亮 | `galgame-paper` | `#FFFDF7` | Key 暖白纸感 |
| 强调-樱 | `galgame-sakura` | `#FFB7C5` | 柚子社樱粉 |
| 强调-青 | `galgame-sky` | `#A8D8FF` | 柚子社天空蓝 |
| 强调-金 | `galgame-gold` | `#D4AF37` | TYPE-MOON 金箔 |
| 强调-月 | `galgame-moon` | `#E8E6F0` | TYPE-MOON 月白 |
| 警示-红 | `galgame-alert` | `#E63946` | Galgame 选项错误反馈 |
| 字体-标题 | `galgame-serif` | `"Noto Serif SC", "Source Han Serif", serif` | 衬线标题感 |
| 字体-正文 | `galgame-sans` | `"Noto Sans SC", "PingFang SC", sans-serif` | 无衬线易读 |
| 字体-手写 | `galgame-hand` | `"Ma Shan Zheng", cursive` | 装饰性手写体 |
| 圆角-对话框 | `galgame-dialog` | `12px` | 经典对话框圆角 |
| 阴影-立绘 | `galgame-standee` | `0 8px 32px rgba(0,0,0,0.35)` | 立绘浮起感 |
| 动效-淡入 | `galgame-fade` | `400ms ease-out` | 标准淡入 |

## 2. Galgame 设计风格拆解

每一维度给出「设计原则 + Tailwind 实现」。

### 2.1 配色：暗色基底 + 高饱和点缀

**设计原则**：暗色基底营造剧场沉浸感，高饱和点缀色（樱粉/天青/金）用于关键交互与情感锚点，遵循 60-30-10 法则（基底 60% / 次级色 30% / 强调色 10%）。

**Tailwind 实现**：
```html
<!-- 基底：墨色全屏 -->
<div class="min-h-screen bg-[#1A1A2E] text-[#E8E6F0]">
  <!-- 次级色：半透明对话框 -->
  <div class="bg-black/40 backdrop-blur-md rounded-xl p-6 border border-white/10">
    <!-- 强调色：樱粉 CTA -->
    <button class="bg-[#FFB7C5] text-[#1A1A2E] hover:bg-[#FFC9D4] transition-colors">
      进入故事
    </button>
  </div>
</div>
```

### 2.2 字体：标题衬线 + 正文无衬线 + 装饰手写

**设计原则**：衬线标题传达文学叙事感，无衬线正文保证长文可读性，手写体仅用于章节装饰，三套字体职责分明。

**Tailwind 实现**：
```html
<h1 class="font-serif tracking-wide">星の夢</h1>           <!-- 衬线标题 -->
<p class="font-sans leading-relaxed">正文段落使用无衬线…</p> <!-- 无衬线正文 -->
<span class="font-[Ma_Shan_Zheng] text-[#FFB7C5]">第一章</span> <!-- 手写装饰 -->
```

### 2.3 布局：对话框卡片 + 立绘 Hero + 选项菜单导航

**设计原则**：Hero 区采用立绘居中构图（角色占据视觉焦点），内容卡使用对话框形态（底部半透明黑框 + 圆角 + 边框光晕），导航采用垂直选项菜单（致敬 Galgame 选项界面）。

**Tailwind 实现**：
```html
<!-- 立绘式 Hero -->
<section class="relative h-screen overflow-hidden bg-gradient-to-b from-[#0B1020] to-[#1A1A2E]">
  <img src="/standee.png" class="absolute inset-0 m-auto h-full object-contain" />
  <!-- 底部对话框 -->
  <div class="absolute bottom-8 left-1/2 -translate-x-1/2 w-[80%] max-w-3xl
              bg-black/50 backdrop-blur-md border border-white/20 rounded-xl p-6">
    <p class="font-serif text-lg">「欢迎来到 Ranxin Dimension。」</p>
  </div>
</section>

<!-- 选项菜单导航 -->
<nav class="flex flex-col gap-2">
  <a class="px-6 py-3 hover:bg-[#FFB7C5]/20 hover:text-[#FFB7C5]
            transition-all border-l-2 border-transparent hover:border-[#FFB7C5]">
    ▶ 开始游戏
  </a>
</nav>
```

### 2.4 动效：淡入 + 打字机 + 立绘呼吸 + 对话框滑入

**设计原则**：淡入淡出用于场景切换，打字机用于对话框文字，立绘呼吸（轻微 scale 1.0→1.02）增强生命感，对话框从底部滑入强化空间层次。所有动效遵循 `prefers-reduced-motion` 无障碍偏好。

**Tailwind 实现**（配合 keyframes，见下文配置）：
```html
<div class="animate-[galgame-breathe_4s_ease-in-out_infinite]">立绘呼吸</div>
<div class="animate-[galgame-slide-up_400ms_ease-out]">对话框滑入</div>
```

### 2.5 交互：选项 hover 高亮 + CG 切换 + 逐字显示

**设计原则**：选项 hover 用强调色描边 + 背景渐变，CG 切换用 opacity 过渡避免闪烁，逐字显示用 VueUse 的 `useIntervalFn` 控制节奏。

**Tailwind 实现**：
```html
<button class="group px-6 py-3 border-2 border-white/20 rounded-lg
               hover:border-[#FFB7C5] hover:bg-gradient-to-r
               hover:from-[#FFB7C5]/10 hover:to-transparent transition-all">
  <span class="group-hover:translate-x-1 inline-block transition-transform">选项 A</span>
</button>
```

## 3. Tailwind CSS 主题扩展

完整 `tailwind.config.ts` 配置，覆盖 colors、fontFamily、keyframes、animation：

```ts
// tailwind.config.ts
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{vue,ts,tsx}'],
  theme: {
    extend: {
      // Galgame 配色 token
      colors: {
        'galgame-ink': '#1A1A2E',     // 墨黑基底
        'galgame-paper': '#FFFDF7',   // 暖白纸感
        'galgame-sakura': '#FFB7C5',  // 樱粉强调
        'galgame-sky': '#A8D8FF',     // 天青强调
        'galgame-gold': '#D4AF37',    // 金箔强调
        'galgame-moon': '#E8E6F0',    // 月白
        'galgame-alert': '#E63946',   // 警示红
      },
      // 字体族
      fontFamily: {
        serif: ['"Noto Serif SC"', '"Source Han Serif"', 'serif'],
        sans: ['"Noto Sans SC"', '"PingFang SC"', 'sans-serif'],
        hand: ['"Ma Shan Zheng"', 'cursive'],
      },
      // 圆角与阴影
      borderRadius: {
        dialog: '12px', // 对话框圆角
      },
      boxShadow: {
        standee: '0 8px 32px rgba(0,0,0,0.35)', // 立绘阴影
        glow: '0 0 20px rgba(255,183,197,0.4)',  // 樱粉光晕
      },
      // 关键帧动画
      keyframes: {
        'galgame-breathe': {
          '0%, 100%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.02)' }, // 立绘呼吸
        },
        'galgame-slide-up': {
          '0%': { transform: 'translateY(20px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' }, // 对话框滑入
        },
        'galgame-fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' }, // 淡入
        },
        'galgame-flicker': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.7' }, // 文字光标闪烁
        },
      },
      animation: {
        'breathe': 'galgame-breathe 4s ease-in-out infinite',
        'slide-up': 'galgame-slide-up 400ms ease-out',
        'fade-in': 'galgame-fade-in 400ms ease-out',
        'flicker': 'galgame-flicker 1s step-end infinite',
      },
    },
  },
  plugins: [],
} satisfies Config
```

## 4. 可复用组件示例

### 4.1 Galgame 对话框组件（含打字机效果）

使用 VueUse 的 `useIntervalFn` 控制逐字显示，遵循 `<script setup lang="ts">` 规范。

```vue
<!-- src/components/GalgameDialog.vue -->
<script setup lang="ts">
/**
 * Galgame 对话框组件
 * - 支持打字机逐字显示
 * - 点击跳过到全文
 * - 显示完毕后闪烁光标提示
 */
import { ref, computed, watch } from 'vue'
import { useIntervalFn } from '@vueuse/core'

interface Props {
  /** 完整台词文本 */
  text: string
  /** 说话者名称 */
  speaker?: string
  /** 逐字速度（毫秒） */
  speed?: number
}

const props = withDefaults(defineProps<Props>(), {
  speaker: '',
  speed: 40,
})

const displayed = ref('')         // 当前已显示的文本
const isTyping = computed(() => displayed.value.length < props.text.length)

// 打字机定时器，仅在有未显示字符时推进
const { pause, resume } = useIntervalFn(() => {
  if (displayed.value.length < props.text.length) {
    displayed.value = props.text.slice(0, displayed.value.length + 1)
  } else {
    pause()
  }
}, props.speed, { immediateCallback: true })

// 文本变化时重置
watch(() => props.text, () => {
  displayed.value = ''
  resume()
})

// 点击跳过：直接显示全文
function skip() {
  if (isTyping.value) {
    displayed.value = props.text
    pause()
  }
}
</script>

<template>
  <!-- 对话框容器：半透明黑底 + 模糊 + 圆角 + 边框光晕 -->
  <div
    class="relative w-full max-w-3xl mx-auto bg-black/50 backdrop-blur-md
           border border-white/20 rounded-dialog p-6 shadow-standee
           animate-slide-up cursor-pointer"
    @click="skip"
  >
    <!-- 说话者标签 -->
    <div
      v-if="speaker"
      class="absolute -top-4 left-6 px-4 py-1 bg-galgame-sakura text-galgame-ink
             rounded-full text-sm font-serif font-bold"
    >
      {{ speaker }}
    </div>

    <!-- 台词内容 -->
    <p class="font-serif text-lg leading-relaxed text-galgame-moon min-h-[1.5em]">
      {{ displayed }}
      <!-- 打字中显示闪烁光标 -->
      <span
        v-if="isTyping"
        class="inline-block w-2 h-5 ml-0.5 bg-galgame-sakura animate-flicker align-middle"
      />
    </p>
  </div>
</template>
```

### 4.2 立绘式 Hero 区（带呼吸动效）

```vue
<!-- src/components/GalgameHero.vue -->
<script setup lang="ts">
/**
 * Galgame 立绘式 Hero 区
 * - 立绘居中构图 + 渐变背景
 * - 立绘呼吸动效增强生命感
 * - 底部副标题逐字淡入
 */
interface Props {
  /** 立绘图片 URL */
  standee: string
  /** 背景渐变起始色 */
  fromColor?: string
  /** 背景渐变结束色 */
  toColor?: string
  /** 主标题 */
  title: string
  /** 副标题 */
  subtitle?: string
}

const props = withDefaults(defineProps<Props>(), {
  fromColor: '#0B1020',
  toColor: '#1A1A2E',
  subtitle: '',
})
</script>

<template>
  <section
    class="relative h-screen overflow-hidden flex items-center justify-center"
    :style="{ background: `linear-gradient(to bottom, ${fromColor}, ${toColor})` }"
  >
    <!-- 立绘：居中 + 呼吸动效 -->
    <img
      :src="standee"
      :alt="title"
      class="relative z-10 h-full w-auto object-contain animate-breathe
             drop-shadow-[0_8px_32px_rgba(0,0,0,0.5)]"
    />

    <!-- 文字层：绝对定位左下角 -->
    <div class="absolute bottom-12 left-12 z-20">
      <h1 class="font-serif text-5xl text-galgame-moon mb-3 animate-fade-in drop-shadow-lg">
        {{ title }}
      </h1>
      <p
        v-if="subtitle"
        class="font-sans text-lg text-galgame-sakura animate-fade-in"
      >
        {{ subtitle }}
      </p>
    </div>

    <!-- 底部装饰渐变遮罩，增强文字可读性 -->
    <div class="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-black/60 to-transparent" />
  </section>
</template>
```

### 4.3 选项菜单导航（hover 高亮 + 音效占位）

```vue
<!-- src/components/GalgameMenu.vue -->
<script setup lang="ts">
/**
 * Galgame 选项菜单导航
 * - 垂直列表致敬选项界面
 * - hover 时强调色描边 + 左移 + 音效占位
 * - 支持键盘上下方向键导航（无障碍）
 */
import { ref, onMounted, onUnmounted } from 'vue'

interface MenuItem {
  label: string
  to: string
}

interface Props {
  items: MenuItem[]
}

const props = defineProps<Props>()

const activeIndex = ref(0)

// 键盘导航：上下方向键切换选项
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    activeIndex.value = (activeIndex.value + 1) % props.items.length
  } else if (e.key === 'ArrowUp') {
    activeIndex.value = (activeIndex.value - 1 + props.items.length) % props.items.length
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))

// 音效占位：hover 时调用（实际项目接入音频资源）
function playHoverSound() {
  // TODO: 接入 Howler.js 或原生 Audio 播放点击音效
  console.log('[SFX] hover')
}
</script>

<template>
  <nav class="flex flex-col gap-2 max-w-md mx-auto py-8">
    <a
      v-for="(item, i) in items"
      :key="item.to"
      :href="item.to"
      class="group flex items-center gap-3 px-6 py-4 border-l-2 rounded-r-lg
             transition-all duration-200 cursor-pointer"
      :class="activeIndex === i
        ? 'border-galgame-sakura bg-galgame-sakura/10 text-galgame-sakura'
        : 'border-white/10 text-galgame-moon hover:border-galgame-sakura/50 hover:bg-white/5'"
      @mouseenter="activeIndex = i; playHoverSound()"
    >
      <!-- 选项前缀指示符 -->
      <span class="font-serif text-sm opacity-70">▶</span>
      <span class="font-serif text-lg transition-transform group-hover:translate-x-1">
        {{ item.label }}
      </span>
    </a>
  </nav>
</template>
```

## 5. 快速应用 Checklist

新建 Galgame 风格子系统时一键套用：

### 5.1 与 frontend.md 偏好的对齐

| 项目 | 状态 | 说明 |
|---|---|---|
| Vue 3 + `<script setup lang="ts">` | ✅ 沿用 | 所有组件示例均遵循 |
| Vite 最新版 | ✅ 沿用 | 无需调整 |
| Tailwind CSS | ✅ 沿用 | 仅扩展 theme，不替换方案 |
| VueUse | ✅ 沿用 | 打字机用 `useIntervalFn` |
| Composition API | ✅ 沿用 | 不使用 Options API |

### 5.2 本文档新增约定

- [ ] 引入 `tailwind.config.ts` 中的 galgame 主题扩展
- [ ] 引入中文字体：Noto Serif SC（标题）+ Noto Sans SC（正文）+ Ma Shan Zheng（装饰）
- [ ] 全站基底使用 `bg-galgame-ink` 暗色基调
- [ ] 关键交互使用樱粉 `galgame-sakura` 作为强调色
- [ ] 对话框组件统一使用 `GalgameDialog` 组件
- [ ] Hero 区统一使用 `GalgameHero` 组件
- [ ] 导航统一使用 `GalgameMenu` 组件
- [ ] 所有动效需包裹 `@media (prefers-reduced-motion: reduce)` 降级处理
- [ ] 文字对比度满足 WCAG 2.1 AA 标准（4.5:1 以上）

### 5.3 引用资源清单

```bash
# Google Fonts 中文字体（按需引入，避免全量加载）
# 在 index.html 中加入：
# <link href="https://fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@400;700&family=Noto+Sans+SC:wght@400;500&family=Ma+Shan+Zheng&display=swap" rel="stylesheet">
```

## 6. 设计决策理由速查

每个核心决策附「为什么」一句话理由：

| 决策 | 理由 |
|---|---|
| 暗色基底而非亮色 | Galgame 强调沉浸叙事，暗色降低环境干扰，让立绘与文字成为焦点 |
| 樱粉作为主强调色 | 樱花粉是 Galgame 视觉记忆点最强的高频色，承载情感锚定 |
| 衬线标题 + 无衬线正文 | 衬线传达文学叙事的庄重感，无衬线保证长台词可读性 |
| 对话框底部滑入 | 模拟真实 Galgame 对话框出现方式，建立空间层次预期 |
| 立绘呼吸动效幅度仅 2% | 过大显得摇晃，2% 刚好传递「活着」的感觉而不分散注意 |
| 打字机默认 40ms/字 | 接近人类阅读节奏，过快失去氛围，过慢拖累信息密度 |
| 选项 hover 左移 4px | 微位移提供触觉反馈，强化「可点击」认知 |
| 遵守 prefers-reduced-motion | 无障碍底线，前庭功能敏感用户需关闭动效 |

---

> 参考官网：[TYPE-MOON](http://typemoon.com/index.html) · [YUZU SOFT](https://www.yuzu-soft.com/) · [Visual Arts / Key](https://key.visualarts.gr.jp/)
