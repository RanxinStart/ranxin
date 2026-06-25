# 🌸 Galgame 风格前端开发指导 (Ranxin Dimension)

**文档定位**：本项目（Ranxin Dimension）UI/UX 设计偏好与前端落地的风格化补充说明。
**适用范围**：剧情展示模块、角色交互页、沉浸式 Landing Page 等。
**技术栈前置要求**：Vue 3 (`<script setup lang="ts">`) + Vite + Tailwind CSS + VueUse。

---

## 1. 官网调研与美学提炼

为了构建原汁原味的 Galgame 前端体验，我们对业界顶级厂商的官网与游戏 UI 进行了专项调研。

### 1.1 业界风格拆解

| 厂商 / 代表作 | 配色方案 | 字体特征 | 布局结构 | 动效手法 | 信息层级 |
| --- | --- | --- | --- | --- | --- |
| **Key 社**<br/>(Summer Pockets) | 偏爱天空蓝、泪滴青、暖阳黄，多用柔和渐变 | 极细明朝体（衬线），字间距大，字号偏小 | 大面积留白，居中对称排版，极简 UI | 极其缓慢的淡入淡出、环境粒子（雪花/落樱） | 氛围图/CG > 剧情文本 > UI 控件 |
| **TYPE-MOON**<br/>(魔法使之夜) | 极致对比度：深邃黑底 + 猩红/纯白高亮 | 粗犷的现代衬线体，大量使用斜体制造动感 | 沉浸式全屏 Hero 区，UI 元素常隐匿于边缘 | 快速且富有张力的切换、画面抖动（Screen Shake） | 角色立绘/动态 CG > 核心标题 > 导航 |
| **柚子社**<br/>(千恋＊万花) | 高明度马卡龙色（樱粉、薄荷绿），高饱和 | 圆润可爱的黑体或圆体，易读性强 | 不规则多边形边框，Q 版（SD）小人点缀 | 弹性质感的缩放（Bouncy Scale）、悬浮音效 | 角色立绘 = 交互菜单 > 剧情文本 |

### 1.2 Web 设计 Token 提炼表

基于上述调研，我们为项目提取了可复用的全局设计 Token：

| Token 变量语义 | 参考映射 | 推荐 Tailwind 扩展名 | 适用场景 |
| --- | --- | --- | --- |
| `Color-Base-Dark` | TYPE-MOON 的深邃黑底 | `gal-bg` (`#0f172a`) | 页面主背景、沉浸式对话框底色 |
| `Color-Accent-Pink` | 柚子社的樱粉点缀 | `gal-primary` (`#f43f5e`) | 核心按钮悬浮、主角人名框 |
| `Color-Text-White` | 经典的纯净月白 | `gal-moon` (`#f8fafc`) | 剧情正文文字 |
| `Font-Title-Serif` | Key 社的明朝体 | `font-gal-title` | 章节标题、人名、Logo |
| `Font-Body-Sans`  | 柚子社的高易读性黑体 | `font-gal-text`  | 剧情对话、说明文本 |
| `Anim-Duration-Slow`| Key 社的缓慢节奏 | `duration-700` | 场景切换、CG 渐隐渐显 |

---

## 2. Galgame 设计风格拆解

每一项设计原则，均直接映射到具体的 Tailwind 实现方案。

### 2.1 配色：经典暗色基底 + 高饱和点缀色
- **设计原则**：暗色背景能凸显立绘与剧情文本，高饱和点缀色（如樱粉、天青）用于引导视线和交互反馈。
- **为什么这样设计**：确保长时间阅读剧情时不刺眼，同时通过色彩对比突出重要选择，引导玩家操作。
- **Tailwind 实现**：`bg-slate-900 text-gal-moon border-gal-primary/50`

### 2.2 字体：标题用衬线/手写体，正文用无衬线
- **设计原则**：标题/人名使用带有书卷气的衬线体营造复古与情感氛围，正文必须使用无衬线体保证长时间阅读文本的清晰度。
- **为什么这样设计**：在“情感氛围感营造”与“大段文字易读性”之间取得最佳平衡。
- **Tailwind 实现**：标题使用 `font-gal-title tracking-widest`，正文使用 `font-gal-text leading-loose`。

### 2.3 布局：对话框式卡片、立绘式 Hero 区
- **设计原则**：屏幕空间按 “背景(70%) + 立绘(20%) + UI/对话框(10%)” 的比例分配，对话框需绝对居底。
- **为什么这样设计**：最大化还原视觉小说的屏幕空间分配习惯，将玩家视觉重心强制锁定在人物立绘与剧情演出上。
- **Tailwind 实现**：`absolute bottom-8 left-1/2 -translate-x-1/2 w-11/12 max-w-4xl`

### 2.4 动效：打字机文字与立绘呼吸感
- **设计原则**：对话文本必须逐字呈现，静态立绘需附带极缓慢的上下平移/缩放动效。
- **为什么这样设计**：微小而持续的动画能打破静态页面的死板，赋予“纸片人”与文本生命力。
- **Tailwind 实现**：`animate-breathe-slow`（自定义呼吸关键帧），文本展示交由 Vue 逻辑驱动。

### 2.5 交互：选项 hover 高亮与声效反馈
- **设计原则**：鼠标悬停在重要选项上时，必须伴有色彩渐变、阴影发光，并在逻辑上预留音效触发点。
- **为什么这样设计**：极大地增强用户在面临游戏剧情分歧或导航跳转时的参与感和仪式感。
- **Tailwind 实现**：`hover:shadow-[0_0_20px_rgba(244,63,94,0.6)] hover:-translate-y-1 transition-all`

---

## 3. Tailwind CSS 实战示范

### 3.1 主题扩展配置 (`tailwind.config.ts`)

在项目根目录的配置中注入 Galgame 偏好：

```typescript
import type { Config } from 'tailwindcss'

export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        'gal-primary': '#f43f5e', // 樱粉：用于关键反馈与高亮
        'gal-bg': '#0f172a',      // 暗底：深沉夜空的背景色
        'gal-cyan': '#38bdf8',    // 天青：用于次要选项或冷色系场景
        'gal-moon': '#f8fafc',    // 月白：极高对比度的正文字体色
      },
      fontFamily: {
        'gal-title': ['"Noto Serif SC"', 'serif'],  // 带有文学气息的衬线标题
        'gal-text': ['"Noto Sans SC"', 'sans-serif'], // 清晰易读的无衬线正文
      },
      keyframes: {
        // 定义立绘专属的缓慢呼吸动效关键帧
        breathe: {
          '0%, 100%': { transform: 'scale(1) translateY(0)' },
          '50%': { transform: 'scale(1.015) translateY(-6px)' },
        },
      },
      animation: {
        // 绑定呼吸动效，周期为 4 秒，无限循环
        'breathe-slow': 'breathe 4s ease-in-out infinite',
      }
    }
  }
} satisfies Config
```

### 3.2 组件范例 1：Galgame 对话框 (SFC)

使用 `VueUse` 的 `useIntervalFn` 实现顺滑的打字机效果。

```vue
<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import { useIntervalFn } from '@vueuse/core'

const props = defineProps<{
  name: string
  text: string
}>()

const displayedText = ref('')
const currentIndex = ref(0)

// 为什么这样设计：使用 VueUse 精确控制打字机节奏，便于后续接入“快进”或“跳过”功能
const { pause, resume } = useIntervalFn(() => {
  if (currentIndex.value < props.text.length) {
    displayedText.value += props.text[currentIndex.value]
    currentIndex.value++
  } else {
    pause() // 文字显示完毕后停止定时器
  }
}, 50) // 每 50ms 渲染一个字，模拟真实对话语速

// 监听文本变化，重置打字机状态并重新播放
watch(() => props.text, () => {
  displayedText.value = ''
  currentIndex.value = 0
  resume()
})

onMounted(() => resume())
</script>

<template>
  <!-- 对话框容器：绝对定位到底部，毛玻璃背景确保背景图透传但不影响文字阅读 -->
  <div class="absolute bottom-8 left-1/2 -translate-x-1/2 w-11/12 max-w-4xl bg-gal-bg/80 backdrop-blur-md border border-white/20 rounded-xl p-6 shadow-2xl">
    
    <!-- 人名标签：使用绝对定位悬浮在左上角，樱粉色渐变强调角色身份，发光阴影提升质感 -->
    <div class="absolute -top-5 left-6 bg-gradient-to-r from-gal-primary to-rose-400 text-gal-moon px-6 py-1 rounded-t-lg rounded-br-lg font-gal-title font-bold text-lg shadow-[0_0_15px_rgba(244,63,94,0.5)]">
      {{ name }}
    </div>
    
    <!-- 文本主区：固定最小高度防止打字过程中容器跳动，行高宽松提升阅读体验 -->
    <div class="min-h-[80px] text-gal-moon font-gal-text text-xl leading-loose tracking-wide mt-2">
      {{ displayedText }}
    </div>
    
    <!-- 继续图标：底部悬浮弹跳闪烁，提示用户点击进行下一步演出 -->
    <div class="absolute bottom-4 right-4 text-gal-primary animate-bounce cursor-pointer">
      ▼
    </div>
  </div>
</template>
```

### 3.3 组件范例 2：立绘式 Hero 区 (SFC)

```vue
<script setup lang="ts">
defineProps<{
  spriteSrc: string
  altName: string
}>()
</script>

<template>
  <!-- 容器：满屏高度，隐藏溢出，背景采用纯黑色营造电影剧场感 -->
  <div class="relative w-full h-screen overflow-hidden flex justify-center items-end bg-black">
    
    <!-- 立绘图片：应用自定义的缓动呼吸动画，配合巨大阴影拉开与背景的空间感 -->
    <img 
      :src="spriteSrc" 
      :alt="altName" 
      class="max-h-[95vh] object-contain animate-breathe-slow drop-shadow-[0_20px_50px_rgba(0,0,0,0.8)] z-10"
    />
    
    <!-- 底部渐变遮罩：从黑色平滑过渡到透明，为下方的对话框留出干净的显示空间，避免画面杂乱 -->
    <div class="absolute bottom-0 w-full h-1/3 bg-gradient-to-t from-gal-bg to-transparent z-0"></div>
  </div>
</template>
```

### 3.4 组件范例 3：选项菜单导航 (SFC)

```vue
<script setup lang="ts">
defineProps<{
  choices: string[]
}>()

const emit = defineEmits<{
  (e: 'select', index: number): void
}>()

// 为什么这样设计：Galgame 的灵魂在于音效反馈，这里预留接口确保 UI 交互的完整性
const playHoverSound = () => {
  console.log('[Audio Placeholder] Play hover.mp3') // TODO: 接入项目全局 Audio Store
}
</script>

<template>
  <!-- 遮罩层：全屏半透明黑底 + 毛玻璃，使下层背景模糊，强制聚焦用户的选项选择 -->
  <div class="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm space-y-6">
    
    <button 
      v-for="(choice, index) in choices" 
      :key="index"
      @mouseenter="playHoverSound"
      @click="emit('select', index)"
      class="
        relative px-12 py-5 w-[450px] text-gal-moon font-gal-text text-xl tracking-widest
        bg-slate-800/90 border border-slate-500 rounded-full overflow-hidden
        transition-all duration-300 transform 
        hover:-translate-y-1 hover:border-gal-primary hover:shadow-[0_0_25px_rgba(244,63,94,0.6)]
        group
      "
    >
      <!-- hover 时扫过的光晕效果：利用伪元素平移实现，增加交互华丽感 -->
      <div class="absolute inset-0 bg-white/10 -translate-x-full group-hover:translate-x-full transition-transform duration-700 ease-in-out"></div>
      
      <!-- 选项文字：置于 z-10 确保不会被光晕盖住，悬停时文字变色 -->
      <span class="relative z-10 group-hover:text-pink-200 transition-colors">{{ choice }}</span>
    </button>
    
  </div>
</template>
```

---

## 4. 落地清单 (Quick Apply Checklist)

开发新子系统或页面时，请参照以下 Checklist 确保风格落地：

- [ ] **字体规范检查**：剧情大标题/人名是否使用了 `font-gal-title`？大段剧情文本是否使用了 `font-gal-text`？
- [ ] **层级遮罩检查**：弹出选项卡或菜单时，是否添加了 `backdrop-blur-sm` 的遮罩以模糊掉背景剧情层？
- [ ] **交互声效检查**：核心选项按钮的 `mouseenter` 和 `click` 事件是否挂载了全局音效触发器？
- [ ] **打字机组件化**：长文本的呈现是否统一调用了基于 `VueUse` 封装的 `<GalDialogue />` 组件？
- [ ] **性能优化保障**：立绘图和全屏 CG 是否进行了预加载（Preload）处理，避免动画切换时出现白屏？

### 💡 与前端偏好（frontend.md）的关系说明

- **延伸点（继承与发扬）**：
  - 坚持使用 `<script setup lang="ts">` 和 Composition API 组织逻辑。
  - 继续发挥 Tailwind CSS 和 VueUse 的组合优势，不引入重型组件库（如 Element Plus）以保持 UI 的高度定制化。
- **新增点（针对 Galgame 场景的特化）**：
  - 新增 `tailwind.config.ts` 中的特化色板（如 `gal-primary`, `gal-bg`）与特化动效（如 `breathe`）。
  - 新增对鼠标悬停（Hover）事件强制绑定音频反馈的架构约束。
  - 强制规避原生 Alert/Confirm，所有对话与抉择逻辑必须经由内建的沉浸式组件渲染。