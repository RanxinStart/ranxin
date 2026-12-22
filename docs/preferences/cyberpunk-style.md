# 赛博朋克视觉设计参考

**性质：** 可选设计理念，选定后按内容需要采用。深色、霓虹、纹理、斜切与 HUD 是视觉语言；样张、装饰数据和角色档案不形成业务功能清单。

**视觉参考入口：** [工作台 Vue 五场景样张](http://127.0.0.1:23600/rules/cyberpunk-design#design-preview) · [参考范围](http://127.0.0.1:23600/rules/cyberpunk-design#design-reference) · [动效演示](http://127.0.0.1:23600/rules/cyberpunk-design#design-motion)。

**来源：** RanxinBlogDocs《Cyberpunk Web Design》，slug `ai-docs/cyberpunk-web-design`，博客版本 1，日期 2026-04-27；于 2026-10-27 纳入仓库。以下保留博客完整设计正文与代码，移除仅适用于博客侧栏的原文入口。本地使用边界与样张说明是此次整理补充；未读取博客所提到的独立附件。

**AI 使用方式：** 先读本页适用说明；涉及视觉判断时在工作台 Vue 阅读器打开相关样张。与 [Galgame](galgame-style.md)、[高可视化极简](high-visualization-style.md) 同属可选视觉理念；已有选择沿用，尚未选定时按[设计选用约定](../guides/rule-visualization.md)讨论。技术选型参见[前端偏好](frontend.md)。

## 仓库采用边界

- 原文的“信息过载”“多余数据读数”作为氛围手法理解；装饰标识须明确为示意，不能伪造真实指标、告警或状态。
- HUD 适用于内容确有角色或对象档案的场景，不要求每页增加人物、心率、威胁值或进度。样张人物与序列号仅为虚构示意。
- 保留原文 1～2 种主霓虹色、70 / 20 / 10 比例和 2～3 类动画作为构图参考；强调色、纹理与光晕均服从阅读清晰度。
- 原文 `--text-muted: #5a5a6e` 适合装饰小字；承载必要说明时调整为更清楚的颜色。本页样张使用补充色 `#A3A3B8`，它是可读性示意取值。
- 故障只影响装饰副本，正文始终完整；扫描线和噪点局限在样张内部，不覆盖导航和操作。噪点代码中的 `data:image/svg+xml,...` 为占位，需要提供有效纹理后才能使用。
- 提供重播、暂停与静态终态，遵循 `prefers-reduced-motion`；不自动播放声音。窄屏按阅读顺序重排，键盘焦点可见，含义同时有文字表达。
- CSS 是参考实现，需结合项目样式作用域、字体回退与实际内容验证；不直接把原文全局伪元素和无限动画复制到业务页面。

## 博客原稿

## 核心美学公式

> **High Tech, Low Life** — 高科技 + 低生活

设计必须同时传达两种对立感受：技术的先进感与社会的衰败感。一面是精密的全息界面和霓虹光芒，另一面是锈蚀的金属、裸露的线缆和雨水侵蚀的表面。

### 关键原则

- **暗色主导**：背景永远是深色系，黑暗是赛博朋克的画布
- **光是信息**：霓虹光、全息光、屏幕光——光不仅是装饰，更是叙事手段
- **层次叠加**：永远有前景、中景、背景的层次感，用透明度和模糊创造深度
- **信息过载**：界面上永远有"多余"的数据读数、扫描线、状态指示器——这是风格的核心
- **不完美感**：故障、噪点、色差、磨损——完美的表面不属于赛博朋克

---

## 色彩体系

### 暗色基底

- 近黑：`#0a0a0a` ~ `#0d0d0d`
- 深紫：`#0d0b1a`
- 暗蓝：`#0a0e1a`

### 霓虹主色（选 1~2 种）

| 颜色 | 色值 |
|------|------|
| 品红 / 洋红 | `#ff00ff`、`#ff2d95`、`#e91e8c` |
| 青蓝 / 电蓝 | `#00f0ff`、`#0ff`、`#00d4ff` |
| 酸绿 | `#39ff14`、`#00ff41` |
| 霓虹橙 | `#ff6a00`、`#ff8c00` |
| 警告红 | `#ff003c` |

### 使用规则

- 霓虹色仅用于强调元素（边框、文字高亮、图标、线条），不用于大面积填充
- 主色不超过 2 种霓虹色，避免"彩虹乐园"感
- 用色比例：暗色基底 70%、中性色 20%、霓虹色 10%

---

## CSS 变量集

```css
:root {
 /* 暗色基底 */
 --bg-deep: #0a0a0f;
 --bg-surface: #111118;
 --bg-elevated: #1a1a24;

 /* 霓虹色 */
 --neon-magenta: #ff2d95;
 --neon-cyan: #00f0ff;
 --neon-green: #39ff14;
 --neon-orange: #ff6a00;
 --neon-red: #ff003c;
 --neon-gold: #c9a227;

 /* 文字 */
 --text-primary: #e0e0e0;
 --text-muted: #5a5a6e;
 --text-data: var(--neon-cyan);

 /* 光效 */
 --glow-sm: 0 0 5px;
 --glow-md: 0 0 10px, 0 0 20px;
 --glow-lg: 0 0 5px, 0 0 10px, 0 0 20px, 0 0 40px;

 /* 字体 */
 --font-mono: 'Share Tech Mono', 'JetBrains Mono', monospace;
 --font-display: 'Orbitron', 'Rajdhani', sans-serif;
 --font-body: 'IBM Plex Mono', 'DM Mono', monospace;
 --font-cjk: 'Noto Sans SC', sans-serif;
}
```

---

## 字体推荐

| 用途 | 字体 | 备选 |
|------|------|------|
| 标题 / 数据读数 | `Share Tech Mono` | `JetBrains Mono`、`Fira Code` |
| 大标题 / 展示 | `Orbitron` | `Rajdhani`、`Audiowide` |
| 正文 | `IBM Plex Mono` | `Source Code Pro`、`DM Mono` |
| 中文 | `Noto Sans SC` | 思源黑体 |

---

## 常用实现模式

### 霓虹文字

```css
.neon-text {
 font-family: var(--font-display);
 color: var(--neon-cyan);
 text-shadow: var(--glow-sm) var(--neon-cyan), var(--glow-md) var(--neon-cyan);
 text-transform: uppercase;
 letter-spacing: 0.2em;
}
```

### 霓虹边框卡片

```css
.cyber-card {
 background: var(--bg-surface);
 border: 1px solid var(--neon-cyan);
 box-shadow: var(--glow-sm) var(--neon-cyan), inset 0 0 30px rgba(0, 240, 255, 0.03);
 clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));
}
```

### 故障动画

```css
.glitch { position: relative; }
.glitch::before,
.glitch::after {
 content: attr(data-text);
 position: absolute;
 top: 0; left: 0;
 width: 100%; height: 100%;
}
.glitch::before {
 color: var(--neon-magenta);
 animation: glitch 3s infinite linear alternate-reverse;
 z-index: -1;
}
.glitch::after {
 color: var(--neon-cyan);
 animation: glitch 2s infinite linear alternate;
 z-index: -1;
}
@keyframes glitch {
 0% { clip-path: inset(40% 0 61% 0); transform: translate(-2px, 0); }
 20% { clip-path: inset(92% 0 1% 0); transform: translate(2px, 0); }
 40% { clip-path: inset(43% 0 1% 0); transform: translate(-1px, 0); }
 60% { clip-path: inset(25% 0 58% 0); transform: translate(1px, 0); }
 80% { clip-path: inset(54% 0 7% 0); transform: translate(-2px, 0); }
 100% { clip-path: inset(58% 0 43% 0); transform: translate(0); }
}
```

### 扫描线叠加

```css
.scanlines::after {
 content: '';
 position: fixed;
 inset: 0;
 background: repeating-linear-gradient(0deg, rgba(0,0,0,0.1) 0px, rgba(0,0,0,0.1) 1px, transparent 1px, transparent 2px);
 pointer-events: none;
 z-index: 9999;
}
```

### 噪点纹理

```css
body::before {
 content: '';
 position: fixed;
 inset: 0;
 background-image: url("data:image/svg+xml,...");
 opacity: 0.04;
 pointer-events: none;
 z-index: 9998;
}
```

### 无动画回退

```css
@media (prefers-reduced-motion: reduce) {
 *, *::before, *::after {
 animation-duration: 0.01ms !important;
 animation-iteration-count: 1 !important;
 transition-duration: 0.01ms !important;
 }
}
```

---

## 人物数据框 / HUD 卡片

赛博朋克 UI 的标志性元素，每个角色展示都应包含数据框：

```
┌─────────────────────────────────┐
│ [扫描线叠加]                     │
│ ┌──────────┐ NAME: XXXXX       │
│ │          │ ID: NX-7742       │
│ │ 人物头像 │ THREAT: ████████  │
│ │ (带色差) │ HR: 87 BPM        │
│ │          │ STATUS: ONLINE    │
│ └──────────┘ ████░░░░ 62%      │
│ [底部数据条 / 条形码]            │
└─────────────────────────────────┘
```

实现要点：
- 头像区域叠加扫描线 + RGB 色差偏移
- 边框使用霓虹色发光线条
- 数据读数使用等宽字体，数字右对齐
- 状态指示器使用脉冲动画（呼吸灯）
- 底部附加条形码或序列号装饰

---

## 反模式

| 反模式 | 正确做法 |
|--------|---------|
| 大面积霓虹色填充 | 霓虹色仅用于线条、边框、文字强调 |
| 纯白/亮色背景 | 永远使用深色基底 |
| 过于干净完美的表面 | 叠加噪点、扫描线、微磨损 |
| 使用衬线字体 | 使用等宽或技术感无衬线字体 |
| 居中对称布局 | 不对称、斜切、重叠 |
| 所有元素都发光 | 仅关键元素发光 |
| 只有颜色没有内容 | 配合纹理、光效、数据元素 |
| 动画过多过杂 | 2~3 种动画类型足够 |

---

## 参考作品

- **电影**：《银翼杀手》《银翼杀手2049》《攻壳机动队》《黑客帝国》《阿基拉》
- **游戏**：《赛博朋克2077》《Deus Ex》《Ghostrunner》《Observer》
- **视觉关键词**：霓虹雨夜、垂直贫民窟、全息广告、义体诊所、地下酒吧、数据废墟

## 仓库样张索引

| 场景 | 观察重点 | 原文依据 |
| --- | --- | --- |
| [霓虹雨夜主视觉](http://127.0.0.1:23600/rules/cyberpunk-design#design-sample-opening) | 非对称标题、城市层次、暗色与霓虹比例 | 核心美学公式、色彩体系 |
| [人物 HUD 档案](http://127.0.0.1:23600/rules/cyberpunk-design#design-sample-hud) | 头像占位、等宽读数、斜切边框与状态灯 | 人物数据框 / HUD 卡片 |
| [地下频段列表](http://127.0.0.1:23600/rules/cyberpunk-design#design-sample-terminal) | 密集信息、数字对齐和分组层次 | 关键原则、字体推荐 |
| [数据废墟长文](http://127.0.0.1:23600/rules/cyberpunk-design#design-sample-reading) | 完整正文、低权重纹理与连续阅读 | 字体推荐、霓虹使用规则 |
| [控件状态](http://127.0.0.1:23600/rules/cyberpunk-design#design-sample-states) | 默认、悬停、焦点、选中与不可用 | 霓虹边框卡片、反模式 |

五个场景展示不同形式。城市轮廓由 CSS 生成，人物使用抽象图形占位；所有文字、读数、状态和序列号都是形式示意。样张采用青蓝与品红两种主霓虹色；不要求产品实现档案、终端或频段功能。

动效限定为局部色差故障、HUD 状态灯脉冲及控件 180ms 过渡。故障采用原文 3s 节奏，脉冲 3s 为补充示意参数；样张按钮可暂停或重播，静态状态保留全部文字。普通长文无逐字动画，纹理不运动。

