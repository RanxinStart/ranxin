# Vue 3 + Tailwind CSS 编码规范

> 本文档定义 YouGuan 项目中 Vue 3 + Tailwind CSS 的样式编码规范。所有 Vue 组件**必须**遵守本规范。

---

## 0. 颜色变量强制约束

**[ALWAYS]** 所有颜色**必须**使用 `src/assets/style/variable.scss` 中的 CSS 变量，**禁止**硬编码颜色值。

```vue
<!-- ✅ 正确 -->
<div class="bg-[var(--color-bg-deep)] border-[var(--color-border-purple)]">
  <span class="text-[var(--color-primary-light)]">文本</span>
</div>

<!-- ❌ 错误：禁止硬编码 -->
<div class="bg-[#0e0e1a] border-[rgba(147,112,219,0.15)]">
  <span class="text-[#ffb7c5]">文本</span>
</div>
```

完整颜色变量清单见 [`DEVELOPMENT.md`](../../DEVELOPMENT.md) 的"颜色变量规范"章节。

---

## 1. 核心原则

1. **样式优先使用 Tailwind 工具类**，写在模板的 class 属性中
2. **动画和复杂布局（如关键帧动画、复杂 grid 嵌套、clip-path 等）例外**，使用 `<style scoped>` 编写原生 CSS
3. **同一组 Tailwind 类被 3 个或以上标签复用时**，才提取到 `<script setup>` 中的 `tailwindStyle` 对象。**只出现 1 次或 2 次的样式，必须保持行内，禁止提取**
4. **禁止将可复用的工具类写入 `tailwind.css` 等全局 CSS 文件**，全部在组件的 `tailwindStyle` 对象中管理
5. **禁止使用 `.join(' ')` 拼接 class**，利用 Vue `:class` 原生数组语法和 `...` 解构处理样式合并

---

## 2. tailwindStyle 对象规范

### 2.1 什么时候提取，什么时候不提取

这是本规范最重要的规则，请严格遵守：

```vue
<template>
  <!-- ✅ 只出现 1 次 → 直接写行内 class，不提取 -->
  <header class="flex items-center justify-between px-6 py-4 border-b border-white/10">
    <h1 class="text-xl font-bold text-white">Dashboard</h1>
  </header>

  <!-- ✅ 只出现 2 次 → 保持行内，不提取 -->
  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs">标签 A</span>
  <span class="inline-flex items-center px-2 py-0.5 rounded text-xs">标签 B</span>

  <!-- ✅ 出现 3 次 → 提取到 tailwindStyle -->
  <div :class="tailwindStyle.card">卡片 A</div>
  <div :class="tailwindStyle.card">卡片 B</div>
  <div :class="tailwindStyle.card">卡片 C</div>
</template>
```

**禁止将只出现 1~2 次的样式提取到 tailwindStyle。** tailwindStyle 不是"所有样式的集中管理"，而是"高频复用样式的去重手段"。

### 2.2 核心相同、局部不同的情况

当多个标签共享大部分样式，只有少量差异时，将**重复 3 次以上的核心部分**提取到 tailwindStyle，差异部分在模板中用数组合并：

```vue
<script setup lang="ts">
const tailwindStyle = {
  // ✅ 核心部分出现 4 次，提取
  cornerMark: 'absolute w-5 h-5 opacity-50 transition-opacity-300',
} as const
</script>

<template>
  <!-- 差异部分直接写行内，用数组合并 -->
  <div :class="[tailwindStyle.cornerMark, 'top-1.5 left-1.5 border-t-2 border-l-2 border-[var(--color-primary)]']"></div>
  <div :class="[tailwindStyle.cornerMark, 'top-1.5 right-1.5 border-t-2 border-r-2 border-[var(--color-secondary)]']"></div>
  <div :class="[tailwindStyle.cornerMark, 'bottom-1.5 left-1.5 border-b-2 border-l-2 border-[var(--color-secondary)]']"></div>
  <div :class="[tailwindStyle.cornerMark, 'bottom-1.5 right-1.5 border-b-2 border-r-2 border-[var(--color-primary)]']"></div>
</template>
```

判断逻辑：

```
多个标签的 class 中，共同部分出现 >= 3 次  → 核心部分提取到 tailwindStyle，差异部分行内
多个标签的 class 完全相同，出现 >= 3 次    → 整体提取到 tailwindStyle
```

### 2.3 命名规范

| 规则 | 示例 |
|---|---|
| 使用 camelCase | `cardTitle`，不要用 `card-title` 或 `CardTitle` |
| 语义化命名，描述用途而非外观 | `primaryButton` ✅ / `blueRoundedButton` ❌ |
| 基础样式用名词 | `card`, `avatar`, `badge` |
| 状态样式加状态前缀 | `activeTab`, `disabledInput`, `hoverCard` |
| 布局相关用位置描述 | `pageHeader`, `sidebarSection`, `mainContent` |

---

## 3. class 合并规范

### 3.1 禁止 .join(' ')，使用数组语法

Vue 的 `:class` 原生支持数组，会自动展开并过滤 `false`、`null`、`undefined`。所有 class 合并一律使用数组语法：

```vue
<!-- ❌ 禁止 -->
<span :class="[tailwindStyle.badge, badgeVariantMap[variant]].join(' ')">

<!-- ✅ 正确 -->
<span :class="[tailwindStyle.badge, badgeVariantMap[variant]]">
```

### 3.2 条件样式

```vue
<template>
  <nav>
    <a
      v-for="(item, index) in navItems"
      :key="item.id"
      :class="[
        tailwindStyle.navItem,
        index === activeIndex
          ? tailwindStyle.navItemActive
          : tailwindStyle.navItemInactive,
      ]"
    >
      {{ item.label }}
    </a>
  </nav>
</template>
```

---

## 4. 动画与复杂布局 → 使用 `<style scoped>`

### 4.1 必须保留在 `<style scoped>` 的场景

以下场景**禁止**写在 tailwindStyle 或行内 class 中，必须使用 `<style scoped>`：

- `@keyframes` 关键帧动画
- 多层 `radial-gradient` / `linear-gradient` 背景叠加
- `::before` / `::after` 伪元素生成内容（`content` 属性）
- `::-webkit-scrollbar` 滚动条样式
- `grid-template-areas` 命名网格布局
- `clip-path` / `mask` 复杂形状
- 复合 hover 动效链（同时涉及 transform + shadow + 多属性联动）

### 4.2 必须转为 Tailwind 的场景

以下场景**禁止**写在 `<style scoped>` 中，必须使用 Tailwind（行内或 tailwindStyle）：

- 纯定位属性（`position`, `inset`, `top/left/right/bottom`, `z-index`）
- 纯尺寸属性（`width`, `height`, `max-width` 等）
- 纯 flex/grid 简单排列（`display: flex`, `align-items`, `grid-template-columns` 等）
- 纯颜色/背景色（`background: #xxx`, `color: #xxx`）
- 纯 overflow / pointer-events 等行为属性
- 简单的 `object-fit`, `display`, `transition` 单属性
- 以上属性的任意组合，只要不涉及 4.1 中的场景

**判断方法：** 对 `<style scoped>` 中的每一条规则，逐个属性检查——如果该规则的**所有属性**都能用 Tailwind 工具类直接表达，就必须转为 Tailwind。只有当规则中**至少有一个属性**属于 4.1 的场景时，才允许保留在 CSS 中。

### 4.3 判断标准速查

| 场景 | Tailwind | `<style scoped>` |
|---|---|---|
| `display: flex` + 简单排列 | ✅ | |
| `display: grid` + 简单列定义 | ✅ | |
| `grid-template-areas` 命名网格 | | ✅ |
| `transition-colors` / `hover:scale-105` | ✅ | |
| `@keyframes` 动画 | | ✅ |
| 多步动画链（animation + delay + iteration） | | ✅ |
| 多层 gradient 背景叠加 | | ✅ |
| `clip-path` / `mask` 复杂形状 | | ✅ |
| 简单伪元素（`before:block before:w-2 before:h-2`） | ✅ | |
| 伪元素生成内容（`content: "..."`） | | ✅ |
| `::-webkit-scrollbar` | | ✅ |
| 纯定位 + 尺寸 + 颜色的任意组合 | ✅ | |
| 复合 hover 动效（transform + shadow 联动） | | ✅ |
| 简单 `hover:` / `focus:` 单属性状态 | ✅ | |

### 4.4 背景装饰元素

对于背景装饰（如星星、渐变光晕、vignette 等），由于需要多层 gradient 叠加，**必须使用 `<style scoped>`**：

```vue
<style scoped>
.bg-stars {
  background-image:
    radial-gradient(2px 2px at 50px 80px, rgba(255,255,255,0.8), transparent),
    radial-gradient(2px 2px at 200px 150px, rgba(255,255,255,0.6), transparent);
  background-size: 1000px 400px;
}
</style>

<template>
  <!-- ✅ 包裹容器用 Tailwind -->
  <div class="absolute inset-0 pointer-events-none z-0">
    <!-- ✅ 复杂背景用 CSS class -->
    <div class="bg-stars"></div>
  </div>
</template>
```

---

## 5. Agent 执行检查清单

在生成或修改 Vue 3 组件样式时，逐项检查：

- [ ] **tailwindStyle 中是否只包含被 3 个或以上标签复用的样式？** 只出现 1~2 次的是否已改为行内 class？
- [ ] **是否有"核心相同、局部不同"的样式组？** 核心部分是否已提取，差异部分是否保持行内？
- [ ] **是否所有非动画、非复杂布局的样式都使用了 Tailwind？**
- [ ] **`<style scoped>` 中的每条规则是否都包含至少一个无法用 Tailwind 表达的属性？** 是否有纯定位/尺寸/颜色的规则混入？
- [ ] **`tailwindStyle` 的 key 命名是否为 camelCase 且语义化？**
- [ ] **`tailwindStyle` 是否使用了 `as const`？**
- [ ] **是否全部使用数组语法合并 class？** 代码中是否出现 `.join(' ')`？
- [ ] **动画是否放在了 `<style scoped>` 中？**
- [ ] **`<style scoped>` 中是否只包含动画和复杂布局？**
- [ ] **tailwindStyle 是否声明在 `<script setup>` 顶部，紧跟 import 之后？**
- [ ] **是否没有将可复用样式写入全局 CSS 文件（如 tailwind.css）？**
- [ ] **是否所有颜色都使用了 CSS 变量？** 是否存在硬编码颜色？

---

## 6. 禁止事项

| ❌ 不要这样做 | ✅ 应该这样做 |
|---|---|
| 把只出现 1~2 次的样式也提取到 tailwindStyle | 只出现 1~2 次的直接写行内 class |
| 把纯定位/尺寸/颜色的样式写入 `<style scoped>` | 用 Tailwind 行内或 tailwindStyle |
| 用 `.join(' ')` 拼接 class | 用 Vue 原生数组语法 `[styleA, styleB]` |
| 封装函数返回拼接好的 class 字符串 | 直接在模板 `:class` 中写数组，用 `...` 解构 |
| 在 `tailwindStyle` 中写 `@keyframes` | 放入 `<style scoped>` |
| 使用 BEM 命名 `.card__title--active` | 用 Tailwind + `tailwindStyle` 语义 key |
| 把所有样式都塞进一个巨大的 `tailwindStyle` | 只放 3 次以上复用的，按功能区域分组 |
| 用字符串拼接 class：`'text-' + size` | 用完整类名映射：`{ sm: 'text-sm', md: 'text-base' }` |
| 将可复用样式写入 `tailwind.css` 等全局文件 | 全部在组件的 `tailwindStyle` 对象中管理 |
| 硬编码颜色值 `bg-[#0e0e1a]` | 用 CSS 变量 `bg-[var(--color-bg-deep)]` |

---

## 7. 其他注意事项

- Tailwind class 对 Vue 组件内部元素无效。`[&>svg]:fill-current` 穿透不到内部 SVG，改用 `style` 内联或封装组件。
- 弹出层容器 z-index 要高于相邻滚动区域，否则下拉菜单会被遮挡。
- `unplugin-vue-components` 会自动导入 `src/components/` 下的组件，不需要手动 import。
