---
name: cyberpunk-web-design
description: 生成赛博朋克风格的网页设计与 UI 组件，涵盖霓虹光效、故障纹理、暗色主题、HUD 数据框等视觉体系。适用场景：用户需要创建赛博朋克风格的着陆页、仪表盘、数据面板、人物卡片、海报页面或任何暗色霓虹风格的网页界面时。排除场景：其他设计风格（蒸汽波、极简、复古等）、非网页载体的设计（印刷品、视频）、赛博朋克主题的内容创作（小说、剧本）。
---

# Cyberpunk Web Design

## When to Activate

当用户请求创建以下类型的网页时激活此 Skill：

- 赛博朋克风格的着陆页、首页、宣传页
- 赛博朋克风格的数据仪表盘、监控面板
- 赛博朋克风格的人物卡片、角色展示页
- 赛博朋克风格的海报页面、活动页
- 任何明确要求"赛博朋克"、"cyberpunk"、"霓虹"、"赛博"风格的网页设计

当用户仅说"帮我做一个网页"而未指定风格时，**不激活**此 Skill。

---

## Design Philosophy

赛博朋克的核心美学公式：

> **High Tech, Low Life** — 高科技 + 低生活

设计必须同时传达两种对立感受：技术的先进感与社会的衰败感。一面是精密的全息界面和霓虹光芒，另一面是锈蚀的金属、裸露的线缆和雨水侵蚀的表面。

关键原则：
- **暗色主导**：背景永远是深色系，黑暗是赛博朋克的画布
- **光是信息**：霓虹光、全息光、屏幕光——光不仅是装饰，更是叙事手段
- **层次叠加**：永远有前景、中景、背景的层次感，用透明度和模糊创造深度
- **信息过载**：界面上永远有"多余"的数据读数、扫描线、状态指示器——这是风格的核心
- **不完美感**：故障、噪点、色差、磨损——完美的表面不属于赛博朋克

---

## Visual Elements

### 1. Color（色彩）

**暗色基底（必选）：**
- 近黑：`#0a0a0a` ~ `#0d0d0d`
- 深紫：`#0d0b1a`
- 暗蓝：`#0a0e1a`

**霓虹主色（选 1~2 种）：**
- 品红 / 洋红：`#ff00ff`、`#ff2d95`、`#e91e8c`
- 青蓝 / 电蓝：`#00f0ff`、`#0ff`、`#00d4ff`
- 酸绿：`#39ff14`、`#00ff41`
- 霓虹橙：`#ff6a00`、`#ff8c00`
- 警告红：`#ff003c`

**辅助色：**
- 烟灰：`#1a1a2e`、`#16213e`
- 暗金：`#c9a227`（用于数据读数、警告标识）
- 衰败绿灰：`#2d3436`

**使用规则：**
- 霓虹色仅用于强调元素（边框、文字高亮、图标、线条），不用于大面积填充
- 主色不超过 2 种霓虹色，避免"彩虹乐园"感
- 用色比例建议：暗色基底 70%、中性色 20%、霓虹色 10%

### 2. Light & Shadow（光影）

- **霓虹发光**：使用 `box-shadow` 多层叠加模拟真实霓虹管的光晕扩散
 ```css
 box-shadow: 0 0 5px var(--neon),
 0 0 10px var(--neon),
 0 0 20px var(--neon),
 0 0 40px var(--neon);
 ```
- **色差偏移**：文字或图像边缘的 RGB 分离效果
 ```css
 text-shadow: -2px 0 #ff00ff, 2px 0 #00f0ff;
 ```
- **逆光剪影**：人物或建筑以剪影形式出现，背后是霓虹光源
- **地面反射**：湿润表面上的光斑倒影，用渐变 + 模糊实现
- **体积光**：雾气中的光束效果，用半透明渐变层实现

### 3. Materials & Textures（材质与质感）

- **金属铬面**：`linear-gradient` 模拟金属反射
- **湿润表面**：`backdrop-filter: blur()` + 微透明层模拟雨水/蒸汽
- **全息投影**：半透明叠加层 + 色彩偏移 + 扫描线
- **故障纹理（Glitch）**：CSS `clip-path` 动画 + 随机色块位移
 ```css
 @keyframes glitch {
 0% { clip-path: inset(40% 0 61% 0); transform: translate(-2px, 0); }
 20% { clip-path: inset(92% 0 1% 0); transform: translate(2px, 0); }
 40% { clip-path: inset(43% 0 1% 0); transform: translate(-1px, 0); }
 60% { clip-path: inset(25% 0 58% 0); transform: translate(1px, 0); }
 80% { clip-path: inset(54% 0 7% 0); transform: translate(-2px, 0); }
 100% { clip-path: inset(58% 0 43% 0); transform: translate(0); }
 }
 ```
- **磨损与锈蚀**：噪点纹理叠加，`opacity: 0.03~0.06`
- **CRT 扫描线**：
 ```css
 background: repeating-linear-gradient(
 0deg,
 rgba(0, 0, 0, 0.15) 0px,
 rgba(0, 0, 0, 0.15) 1px,
 transparent 1px,
 transparent 2px
 );
 ```

### 4. Typography（字体与排版）

**推荐字体组合：**

| 用途 | 字体 | 备选 |
|------|------|------|
| 标题 / 数据读数 | `Share Tech Mono` | `JetBrains Mono`、`Fira Code` |
| 大标题 / 展示 | `Orbitron` | `Rajdhani`、`Audiowide` |
| 正文 | `IBM Plex Mono` | `Source Code Pro`、`DM Mono` |
| 中文 | `Noto Sans SC` | 思源黑体 |

**排版规则：**
- 等宽字体是默认选择，赛博朋克的界面本质是终端 / 数据流
- CJK + Latin 混排时注意字间距和行高差异
- 可使用竖排文字（`writing-mode: vertical-rl`）作为装饰性元素
- 数据读数使用等宽字体 + 固定宽度，确保数字对齐
- 大写字母 + `letter-spacing: 0.15~0.3em` 营造冷峻的技术感

### 5. Graphics & Patterns（图形与图案）

- **网格线**：透视网格、等距网格作为背景
 ```css
 background-image:
 linear-gradient(rgba(0, 240, 255, 0.05) 1px, transparent 1px),
 linear-gradient(90deg, rgba(0, 240, 255, 0.05) 1px, transparent 1px);
 background-size: 40px 40px;
 ```
- **电路板纹理**：细线 + 节点的有机几何图案
- **数据可视化**：伪随机的柱状图、折线图、雷达图作为装饰
- **几何切割**：斜切的区块（`clip-path: polygon()`）打破矩形网格
- **警告标识**：三角警告、辐射符号、生物危害符号、条形码、序列号
- **六边形网格**：蜂巢状图案，常用于科技 / 军事风格区域

### 6. Atmosphere & Scene（氛围与场景）

- **垂直城市天际线**：密集的高楼、层层叠叠的建筑轮廓
- **窄巷与密集广告牌**：视觉信息过载的街景
- **天气元素**：雨滴粒子动画、雾气层、蒸汽扩散
 ```css
 /* 雨滴效果 - 伪元素 + 动画 */
 .rain::before {
 content: '';
 position: fixed; inset: 0;
 background-image: url("data:image/svg+xml,..."); /* 雨滴 SVG */
 animation: rain 0.3s linear infinite;
 opacity: 0.3;
 pointer-events: none;
 }
 ```
- **永远的夜晚**：赛博朋克场景几乎不存在白天，日光被摩天楼和污染遮蔽
- **蒸汽与烟雾**：`backdrop-filter: blur()` + 半透明渐变层

### 7. Tech Elements（科技元素）

- **义体 / 机械肢体**：金属关节、发光管线、植入物接口
- **AR 叠加界面**：半透明 UI 层叠加在实景之上
- **全息 HUD**：环形刻度、十字准线、距离读数、状态指示器
- **无人机 / 悬浮载具**：作为场景点缀元素
- **裸露线缆与管道**：`border` + `radial-gradient` 模拟缠绕的线缆
- **神经接口**：后脑 / 颈部的连接点，发光的端口

### 8. Culture & Mood（文化与情绪）

- **孤独感**：单一人物置于巨大的城市 / 数据空间中
- **信息过载**：密集的 UI 元素、不断滚动的数据流
- **底层反抗**：涂鸦风格、DIY 美学、拼贴感
- **企业霸权**：巨型 logo、监控元素、权力符号
- **存在危机**：人与机器的边界模糊、身份质疑

### 9. Digital Connection — Online（数字连接与网络感）

- **"接入"表达**：线缆插入身体、神经接口的视觉符号
- **虚拟空间**：抽象的赛博空间场景——无限延伸的网格、数据塔
- **网络节点图**：节点 + 连线的拓扑图作为装饰背景
- **数据洪流**：瀑布式下落的字符流（Matrix rain 效果）
 ```css
 @keyframes dataFlow {
 from { transform: translateY(-100%); }
 to { transform: translateY(100vh); }
 }
 ```
- **"在线"状态**：脉冲点、呼吸灯、连接信号图标

### 10. Linear Neon Geometry（线性霓虹线条）

- **线性灯带**：干净利落的直线型霓虹，非弯曲霓虹管
- **建筑轮廓勾边**：用 `border` + `box-shadow` 给建筑/卡片勾勒发光边框
- **线条阵列**：等距平行线、交叉网格线
- **区块切割**：线条将画面分割为不同功能区域
- **核心对比**：线 vs. 面——发光线条在纯黑背景上的极致反差
 ```css
 .neon-line {
 height: 1px;
 background: var(--neon-cyan);
 box-shadow: 0 0 4px var(--neon-cyan),
 0 0 8px var(--neon-cyan),
 0 0 16px var(--neon-cyan);
 }
 ```

### 11. Character Data Frames（人物数据框 / HUD 卡片）

赛博朋克 UI 的标志性元素。每个角色展示都应包含数据框。

**结构模板：**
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

**实现要点：**
- 头像区域叠加扫描线 + RGB 色差偏移
- 边框使用霓虹色发光线条
- 数据读数使用等宽字体，数字右对齐
- 状态指示器使用脉冲动画（呼吸灯）
- 底部附加条形码或序列号装饰
- 可叠加红外 / 热成像 / X光 风格的色彩滤镜

---

## CSS Custom Properties（标准变量集）

所有赛博朋克设计应以以下 CSS 变量为基础，根据具体项目调整色值：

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

## Implementation Patterns（实现模式）

### 霓虹文字
```css
.neon-text {
 font-family: var(--font-display);
 color: var(--neon-cyan);
 text-shadow: var(--glow-sm) var(--neon-cyan),
 var(--glow-md) var(--neon-cyan);
 text-transform: uppercase;
 letter-spacing: 0.2em;
}
```

### 霓虹边框卡片
```css
.cyber-card {
 background: var(--bg-surface);
 border: 1px solid var(--neon-cyan);
 box-shadow: var(--glow-sm) var(--neon-cyan),
 inset 0 0 30px rgba(0, 240, 255, 0.03);
 clip-path: polygon(0 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 12px 100%, 0 calc(100% - 12px));
}
```

### 故障动画
```css
.glitch {
 position: relative;
}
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
```

### 扫描线叠加
```css
.scanlines::after {
 content: '';
 position: fixed;
 inset: 0;
 background: repeating-linear-gradient(
 0deg,
 rgba(0, 0, 0, 0.1) 0px,
 rgba(0, 0, 0, 0.1) 1px,
 transparent 1px,
 transparent 2px
 );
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
 background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
 opacity: 0.04;
 pointer-events: none;
 z-index: 9998;
}
```

### 人物数据框（完整实现）
```html
<div class="char-frame">
 <div class="char-frame__scanline"></div>
 <div class="char-frame__image">
 <img src="avatar.jpg" alt="Character" />
 <div class="char-frame__glitch-layer"></div>
 </div>
 <div class="char-frame__data">
 <div class="char-frame__name">RAVEN<span class="blink">_</span></div>
 <div class="char-frame__row"><span class="label">ID</span><span class="value">NX-7742</span></div>
 <div class="char-frame__row"><span class="label">CLASS</span><span class="value">NETRUNNER</span></div>
 <div class="char-frame__row"><span class="label">THREAT</span>
 <div class="char-frame__bar"><div class="char-frame__bar-fill" style="width:78%"></div></div>
 </div>
 <div class="char-frame__row"><span class="label">STATUS</span><span class="value pulse">● ONLINE</span></div>
 </div>
 <div class="char-frame__barcode">|||| ||||| |||| |||||| ||||</div>
</div>
```

```css
.char-frame {
 display: grid;
 grid-template-columns: 120px 1fr;
 background: var(--bg-surface);
 border: 1px solid var(--neon-cyan);
 box-shadow: var(--glow-sm) var(--neon-cyan);
 padding: 16px;
 gap: 16px;
 position: relative;
 font-family: var(--font-mono);
 color: var(--text-primary);
 font-size: 12px;
 max-width: 360px;
}
.char-frame__image {
 position: relative;
 overflow: hidden;
 border: 1px solid rgba(0, 240, 255, 0.3);
}
.char-frame__image img {
 width: 100%;
 display: block;
 filter: saturate(0.7) contrast(1.2);
}
.char-frame__glitch-layer {
 position: absolute;
 inset: 0;
 background: repeating-linear-gradient(
 0deg, transparent 0px, transparent 2px,
 rgba(0, 240, 255, 0.03) 2px, rgba(0, 240, 255, 0.03) 4px
 );
 mix-blend-mode: overlay;
}
.char-frame__scanline {
 position: absolute;
 top: 0; left: 0; right: 0;
 height: 2px;
 background: rgba(0, 240, 255, 0.15);
 animation: scanMove 3s linear infinite;
}
@keyframes scanMove {
 from { top: 0; }
 to { top: 100%; }
}
.char-frame__name {
 font-family: var(--font-display);
 font-size: 16px;
 color: var(--neon-cyan);
 text-shadow: var(--glow-sm) var(--neon-cyan);
 letter-spacing: 0.15em;
 margin-bottom: 8px;
}
.char-frame__row {
 display: flex;
 justify-content: space-between;
 align-items: center;
 padding: 3px 0;
 border-bottom: 1px solid rgba(255,255,255,0.05);
}
.char-frame__row .label {
 color: var(--text-muted);
 font-size: 10px;
 letter-spacing: 0.1em;
}
.char-frame__row .value {
 color: var(--text-data);
}
.char-frame__bar {
 width: 80px;
 height: 6px;
 background: var(--bg-deep);
 border: 1px solid rgba(0, 240, 255, 0.2);
}
.char-frame__bar-fill {
 height: 100%;
 background: var(--neon-cyan);
 box-shadow: var(--glow-sm) var(--neon-cyan);
}
.pulse {
 animation: pulse 2s ease-in-out infinite;
}
@keyframes pulse {
 0%, 100% { opacity: 1; }
 50% { opacity: 0.4; }
}
.blink {
 animation: blink 1s step-end infinite;
}
@keyframes blink {
 0%, 100% { opacity: 1; }
 50% { opacity: 0; }
}
.char-frame__barcode {
 grid-column: 1 / -1;
 font-size: 8px;
 letter-spacing: 0.3em;
 color: var(--text-muted);
 text-align: center;
 border-top: 1px solid rgba(0, 240, 255, 0.1);
 padding-top: 8px;
}
```

---

## Layout Guidelines（布局指南）

- **拒绝居中对称**：使用不对称网格、偏移布局、重叠元素
- **垂直城市感**：多层叠加的区块，模拟城市楼层的层叠感
- **斜切区块**：使用 `clip-path: polygon()` 切割矩形，创造锐利的几何边缘
- **信息密度**：赛博朋克界面信息密度高，不要害怕填满空间
- **Z 轴层次**：善用 `z-index`、`transform: translateZ()`、`backdrop-filter` 创造前后景深

---

## Animation Principles（动画原则）

- **故障闪烁**：短促、随机、不可预测——模拟系统不稳定
- **扫描线移动**：匀速、持续、永不停止——模拟持续监控
- **数据流动**：瀑布式下落或横向滚动——模拟信息洪流
- **呼吸脉冲**：缓慢的明暗交替——模拟系统"活着"的状态
- **打字机效果**：逐字显示——模拟终端输入
- **全息抖动**：微小的位移 + 透明度波动——模拟全息投影的不稳定性

所有动画使用 `prefers-reduced-motion` 媒体查询提供无动画回退：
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

## Anti-Patterns（反模式）

### 绝对不要做的事

| 反模式 | 为什么不行 | 正确做法 |
|--------|-----------|---------|
| 大面积使用霓虹色填充 | 刺眼、廉价感、失去层次 | 霓虹色仅用于线条、边框、文字强调 |
| 纯白或亮色背景 | 赛博朋克不存在明亮的世界 | 永远使用深色基底 |
| 过于干净完美的表面 | 失去"低生活"的衰败感 | 叠加噪点、扫描线、微磨损 |
| 使用衬线字体 | 衬线体传达古典感，与赛博朋克冲突 | 使用等宽或无衬线技术感字体 |
| 居中对称的规整布局 | 太"文明"，缺乏混乱感 | 不对称、斜切、重叠 |
| 所有元素都加发光效果 | 光效泛滥等于没有光效 | 仅关键元素发光，其余保持暗调 |
| 仅用颜色表达赛博风 | 缺乏层次，容易沦为"黑底+彩色字" | 配合纹理、光效、数据元素、故障动画 |
| 忽略信息层级 | 赛博朋克不是"随便堆叠" | 用字号、颜色、透明度区分信息优先级 |
| 动画过多过杂 | 分散注意力，造成视觉疲劳 | 2~3 种动画类型足够，用 timing 区分节奏 |
| 忘记 `prefers-reduced-motion` | 无障碍问题 | 始终提供无动画回退方案 |

### 常见"伪赛博"问题

- **只有颜色没有内容**：用了霓虹色但界面本身没有数据、没有故事、没有信息密度
- **风格与内容脱节**：赛博朋克外壳包裹着完全无关的内容，缺乏语境统一
- **抄袭而非理解**：照搬《赛博朋克2077》的 UI 而不理解其设计逻辑

---

## Reference Moodboard（参考意象板）

当需要灵感时，参考以下作品的视觉语言：

- **电影**：《银翼杀手》《银翼杀手2049》《攻壳机动队》《黑客帝国》《阿基拉》
- **游戏**：《赛博朋克2077》《Deus Ex》《Ghostrunner》《Observer》
- **UI 参考**：《赛博朋克2077》的 HUD 系统、《Deus Ex: Mankind Divided》的菜单系统
- **视觉关键词**：霓虹雨夜、垂直贫民窟、全息广告、义体诊所、地下酒吧、数据废墟

---

## Quality Checklist（交付前检查清单）

每次输出赛博朋克网页设计前，对照以下清单：

- [ ] 背景是否为深色系？
- [ ] 是否至少有 1 种霓虹色作为强调色？
- [ ] 是否有发光效果（`box-shadow` 或 `text-shadow`）？
- [ ] 是否有纹理层（噪点、扫描线、网格之一）？
- [ ] 字体是否为等宽或技术感无衬线字体？
- [ ] 是否有数据读数、状态指示器等"信息过载"元素？
- [ ] 布局是否避免了完全居中对称？
- [ ] 是否有动画元素（故障、扫描、脉冲、数据流之一）？
- [ ] 是否提供了 `prefers-reduced-motion` 回退？
- [ ] 光效是否集中在关键元素上，而非泛滥？
- [ ] 整体是否同时传达了"高科技"和"低生活"两种感受？
