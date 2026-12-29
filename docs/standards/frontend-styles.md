# 前端样式与 UI 组件规范

适用于按 [前端技术规范](../preferences/frontend.md) 新建或迁移的每个前端项目。使用 Tailwind CSS v4 和 Reka UI，视觉风格按项目的设计约定选用。

## Tailwind CSS v4

- 在 Vite 插件中配置 `@tailwindcss/vite`，在 `src/style.css` 写 `@import "tailwindcss";`，由应用入口加载。主题令牌使用 CSS 的 `@theme`。禁止新增 `tailwind.config.js`、其他旧式 Tailwind JS 配置及 PostCSS 配置。
- 禁用 v3 旧写法。`@tailwind` 指令改用 `@import "tailwindcss";`，`bg-opacity-*` 改用颜色透明度修饰符（如 `bg-black/50`），`flex-shrink-*` / `flex-grow-*` 改用 `shrink-*` / `grow-*`。
- 模板样式优先用工具类、断点及状态变体。禁止手动重排 class 字符串。涉及冲突时调整实际类或条件，避免整页纯排序变更。 [Tailwind Vite 安装](https://tailwindcss.com/docs/installation/using-vite) · [主题变量](https://tailwindcss.com/docs/theme) · [v4 升级指南](https://tailwindcss.com/docs/upgrade-guide)

## Tailwind 项目的复用顺序

本节适用于所有已配置 Tailwind CSS 的前端项目。

- 新增或修改界面时，先查找能提供同一用途、语义结构和交互的现有组件。有匹配组件时复用。没有匹配组件时，若至少两个使用处（含同页）满足这三项，且差异能用 props 或 slots 表达，则提取组件。组件内部继续使用 Tailwind 工具类。
- 页面整体布局、只使用一次的结构和仅工具类相同的片段保留在模板中。已有匹配组件或其他规范要求使用组件时，按对应规则执行。
- 主题令牌放在 `@theme`。全局基础样式及须在多个组件上统一生效的选择器规则放在样式入口或其导入文件。组件专属的选择器和关键帧按下节处理。

## 同构列表的 min / max 自适应布局

适用于卡片流、应用 / 技能磁贴、同构信息块等「每行可排多个 item」的列表。单列纵向流（表格行、消息流）、顶部导航、表单字段行与固定比例仪表盘拼版不适用本条。

- **[NEVER]** 不用百分比宽度或固定列数切分 item 宽度，例如 `w-1/3`、`width: 33.33%`、`grid-cols-3 lg:grid-cols-4`、`repeat(3, 1fr)`，也不靠 `@media` / 断点变体写死「某屏幕每行 N 个」。
- **[ALWAYS]** item 显式声明固定长度单位的 `min-width` 与 `max-width`（`min < max`，单位用 `rem` 或 `px`），容器使用自动换行或自动填充布局，每行容纳多少个 item 由容器当前实际可用宽度自动算出，不写死列数。
- **[ALWAYS]** item 的最小宽度写成 `min-width: min(<期望最小宽度>, 100%)`。其中 `100%` 只是容器比 item 还窄时的防横向溢出保护，不是按百分比分配 item 宽度；不要在 item 上另写 `w-full` 或 `min-w-0` 把该最小宽度抵消掉。

推荐写法（按场景二选一）：

1. **Flex 自动换行（首选，item 直接持有 min / max，最后一行不会拉成通栏）：**

   ```css
   .auto-item-list {
     display: flex;
     flex-wrap: wrap;
     align-items: stretch; /* 同行 item 等高 */
     justify-content: flex-start;
     gap: 0.875rem;
   }
   .auto-item-list > * {
     flex: 1 1 20rem;              /* 以期望最小宽度为基准弹性伸缩 */
     min-width: min(20rem, 100%);  /* 期望最小宽度，窄于它时防溢出 */
     max-width: 27rem;             /* 最大宽度上限 */
   }
   ```

   Tailwind v4 工具类等价写法：容器 `flex flex-wrap items-stretch gap-3.5`，item `flex-[1_1_20rem] min-w-[min(20rem,100%)] max-w-[27rem]`。

2. **Grid 自动填充（需要严格网格轨道对齐时）：** `grid-template-columns: repeat(auto-fill, minmax(min(20rem, 100%), 27rem))`，轨道数由 `auto-fill` 按最小宽度自动计算，不再叠加 `grid-cols-*` 断点列数类。

阈值与验收：

- 数值按内容定，不把示例的 `20rem / 27rem` 当全仓固定值：`min-width` 取 item 标题与主操作按钮不挤压换行错位的最低舒适宽度；`max-width` 取阅读行宽不失控的上限（一般取最小宽度的 1.2–1.5 倍）。
- 验收时至少在 2 种以上容器宽度（含窄屏）实测：每行 item 数随宽度连续增减；item 计算宽度落在 `[min-width, max-width]` 区间内（极窄屏触发 `100%` 保护除外）；最后一行不足一整行时 item 不宽于 `max-width` 且同行等高；390px 视口无横向页面溢出。

## 工作区式布局规范

适用于新建或调整编辑器、工具型 App、数据管理与多区域交互界面（含工作台及 Tools）；不要求普通阅读页、营销页或单列内容流采用工作区结构。布局由窗口尺寸决定，而非由内容状态决定。

### 空间组织

- 充分利用应用窗口的可用宽高，形成完整的工作区，而非传统网页式的纵向堆叠。
- 按功能划分主内容区、操作区、辅助信息区；优先横向组织，主要操作就近放置。
- 工作区整体填满可用空间，但不强行拉伸图片、卡片或文字，也不为填满而增加无意义的内容。
- 宽屏优先增加并行展示的信息量，窄屏根据容器实际尺寸合理重排。

### 布局稳定性

- 先确定各区域的空间分配，再渲染区域内部内容。内容不得反向决定外部区域的尺寸。
- 空数据、加载、搜索、结果更新、选中对象、参数切换等状态变化时，保持各主要区域的位置与宽高不变。
- 即使暂无内容，也保留对应区域，使用空态、加载态或禁用态替代，不临时移除区域。
- 长列表、长文字和大量结果在所属区域内独立滚动，不撑大整个工作区或挤压其他区域。
- 主要操作按钮保持位置稳定，不因操作前后状态变化而跳动。
- 仅在窗口尺寸改变、用户主动调整布局或切换独立工作模式时，允许主要区域重新分配空间。

### 验收

- 在常规窗口、窄窗口和超宽屏下检查空间利用与操作可达性。
- 在相同窗口尺寸下，依次验证空态、加载态、结果态及连续交互；对比主要区域的位置与宽高，确认没有非预期布局跳动。
- 内容增加或减少时，不发生遮挡、异常拉伸及页面横向溢出。

不统一左右比例、卡片样式或配色；同构列表仍按本文件的 min / max 自适应原则处理。

## Vue 局部样式

只有工具类和已有主题令牌难以清楚表达的组件专属样式才使用 `<style scoped>`，例如组件专用关键帧、复杂关系选择器、浏览器伪元素或必须命中的第三方 DOM 选择器。保持选择器与作用域尽可能小。全局令牌、全局基础规则及跨组件共享 CSS 放在样式入口或其导入文件。可用现有工具类表达的间距、颜色、排版和布局直接写工具类。

## Reka UI 与弹窗

- 第三方 UI 组件框架仅使用 `reka-ui`。交互、焦点、键盘和无障碍语义复用 Reka UI 原语，外观由 Tailwind v4 与项目主题实现。基础封装放在 `components/base/`。其他第三方 UI 框架受本规范禁止。
- 业务弹窗和命令式弹出使用 [`@stardev/fn-component-gen`](fn-component-gen.md) 调用，弹窗组件内部使用合适的 Reka UI 原语。危险操作遵循根规则，使用明确的确认和取消路径。 [Reka UI Dialog](https://reka-ui.com/docs/components/dialog) · [Reka UI Alert Dialog](https://reka-ui.com/docs/components/alert-dialog)
- 与当前页面按钮绑定的非模态导航展开可直接使用 Reka `Popover`。将触发器与内容一起声明，沿用其锚点定位、键盘关闭和焦点恢复。涉及业务表单、敏感数据或操作确认的弹窗统一走单宿主。 [Reka UI Popover](https://reka-ui.com/docs/components/popover)
