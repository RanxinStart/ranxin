<script setup lang="ts">
import { computed, ref, toRefs } from "vue";
import type { RuleDesign } from "@/types/rules";

type Sample = NonNullable<RuleDesign["gallery"]>["samples"][number];
const props = defineProps<{ design: RuleDesign; sample: Sample }>();
const { design, sample } = toRefs(props);
const selectedElement = ref("A");
const selectedLayout = ref<"A" | "B">("A");
const emphasized = ref(false);
const replayKey = ref(0);
const dialog = ref<HTMLDialogElement | null>(null);
const layoutDetails = {
  A: { space: "紧凑排列", reading: "连续阅读", boundary: "更少的分组边界" },
  B: { space: "疏朗分组", reading: "分块阅读", boundary: "更清楚的区域边界" },
} as const;
const comparisonResult = computed(
  () => `当前示意：构图 ${selectedLayout.value}。两种形式不代表业务优先级。`,
);

function openDialog(): void {
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}
</script>

<template>
  <div v-if="sample.kind === 'overview'" class="minimal-overview">
    <header class="minimal-overview-header">
      <div>
        <p class="minimal-eyebrow">SPACING / GROUPING</p>
        <h4>把信息放回合适的位置。</h4>
        <p>让距离、分组与对齐，先于解释建立秩序。</p>
      </div>
      <span class="minimal-outline-symbol" aria-hidden="true">◇</span>
    </header>
    <div class="minimal-overview-grid">
      <section class="minimal-surface">
        <p class="minimal-mini-label">一组并列内容</p>
        <fieldset class="minimal-element-grid">
          <legend class="minimal-sr-only">选择演示元素</legend>
          <button
            v-for="(element, index) in ['A', 'B', 'C']"
            :key="element"
            type="button"
            :aria-pressed="selectedElement === element"
            @click="selectedElement = element"
          >
            <span class="minimal-element-icon" aria-hidden="true">{{
              ["◧", "▥", "◇"][index]
            }}</span>
            <strong>元素 {{ element }}</strong><small>相同层级，统一视觉权重</small>
          </button>
        </fieldset>
      </section>
      <aside class="minimal-context-panel" aria-live="polite">
        <span class="minimal-mini-label">渐进展示 / 选中元素</span>
        <h5>元素 {{ selectedElement }}</h5>
        <p>轻量边框界定范围，辅助说明靠近当前对象；选中只表示本样张的视觉焦点。</p>
        <span class="minimal-token-strip">8 / 12 / 16 / 24 / 32</span>
      </aside>
    </div>
  </div>

  <div v-else-if="sample.kind === 'relations'" class="minimal-relation-study">
    <header>
      <p class="minimal-eyebrow">RELATIONSHIPS / 已知关系的形式示意</p>
      <h4>让连接，拥有明确的含义。</h4>
      <p>本例预设 A → B，再按条件 X / Y 分支。它只演示图形，不定义真实业务流程。</p>
    </header>
    <figure
      class="minimal-graph"
      aria-label="示意前提：元素 A 指向 B；B 按条件 X 指向 C，按条件 Y 指向 D。"
    >
      <div class="minimal-graph-node">
        <span>01 / INPUT</span><strong>元素 A</strong><small>已有的起点</small>
      </div>
      <span class="minimal-graph-arrow" aria-hidden="true">→</span>
      <div class="minimal-graph-node minimal-node-b">
        <span>02 / CONTEXT</span><strong>元素 B</strong><small>已有的条件</small>
      </div>
      <div class="minimal-graph-branches">
        <div>
          <span>条件 X →</span>
          <div class="minimal-graph-node"><span>03 / BRANCH</span><strong>元素 C</strong></div>
        </div>
        <div>
          <span>条件 Y →</span>
          <div class="minimal-graph-node"><span>04 / BRANCH</span><strong>元素 D</strong></div>
        </div>
      </div>
    </figure>
    <div class="minimal-graph-legend">
      <span>容器表达分组</span><span>→ 方向来自示例前提</span><span>文字说明不依赖颜色</span>
    </div>
  </div>

  <div v-else-if="sample.kind === 'comparison'" class="minimal-comparison">
    <header>
      <p class="minimal-eyebrow">COMPARE / 两种构图</p>
      <h4>相同的信息，换一种组织。</h4>
      <p>相同属性放在相同位置，比较视觉取舍；选择只影响下面的示意状态。</p>
    </header>
    <fieldset class="minimal-compare-grid">
      <legend class="minimal-sr-only">选择构图</legend>
      <button
        v-for="layout in ['A', 'B'] as const"
        :key="layout"
        type="button"
        class="minimal-compare-option"
        :aria-pressed="selectedLayout === layout"
        @click="selectedLayout = layout"
      >
        <span class="minimal-compare-head"
          ><strong>构图 {{ layout }}</strong><span class="minimal-radio" aria-hidden="true" /></span
        >
        <span class="minimal-layout-sketch" :class="`minimal-sketch-${layout}`" aria-hidden="true"
          ><i /><i /><i /><i /></span
        >
        <span class="minimal-compare-row"
          ><span>空间</span><strong>{{ layoutDetails[layout].space }}</strong></span
        >
        <span class="minimal-compare-row"
          ><span>阅读</span><strong>{{ layoutDetails[layout].reading }}</strong></span
        >
        <span class="minimal-compare-row"
          ><span>边界</span><strong>{{ layoutDetails[layout].boundary }}</strong></span
        >
      </button>
    </fieldset>
    <p class="minimal-result" aria-live="polite">{{ comparisonResult }}</p>
  </div>

  <div v-else-if="sample.kind === 'reading'" class="minimal-reading">
    <aside class="minimal-outline" aria-label="本页结构示意">
      <span class="minimal-mini-label">本页结构示意</span>
      <p class="is-current">01　主要内容</p>
      <p>02　辅助解释</p>
      <p>03　完整上下文</p>
      <small>短说明靠近对象，长内容保留完整阅读空间。</small>
    </aside>
    <article>
      <p class="minimal-eyebrow">READING / 信息的视觉层次</p>
      <h4>留白，让关系更清楚。</h4>
      <p class="minimal-lede">
        {{
          design.typography?.[0]?.sample ?? "当页面不急于强调所有事情，重要的内容便有了自己的位置。"
        }}
      </p>
      <p>
        正文以约 15px 与 1.7
        倍行高建立连续的阅读节奏。标题、说明和技术标识承担不同角色，同级内容使用一致的间距与对齐。
      </p>
      <p>边框负责分组，图形负责解释已有关系。对单一事实，直接清楚地写出来，就已经足够。</p>
      <details class="minimal-detail">
        <summary>展开辅助说明</summary>
        <div>
          <p>
            {{ design.typography?.[0]?.reason ?? "展开后保留完整说明，减少默认状态下的信息竞争。" }}
          </p>
          <code>background → surface → content</code>
        </div>
      </details>
      <footer>INTER / 系统无衬线　·　4px 间距步长　·　低饱和蓝灰</footer>
    </article>
  </div>

  <div v-else-if="sample.kind === 'states'" class="minimal-states">
    <header>
      <p class="minimal-eyebrow">FEEDBACK / 状态变化也要克制</p>
      <h4>让反馈可见，让含义清楚。</h4>
      <p>试试鼠标、Tab 焦点和点击。过渡约 180ms，状态同时保留文字标识。</p>
    </header>
    <div class="minimal-state-grid">
      <div class="minimal-controls">
        <span class="minimal-mini-label">控件状态</span>
        <button type="button" class="minimal-action" @click="openDialog">打开浮层示意 ↗</button>
        <button
          type="button"
          class="minimal-action"
          :aria-pressed="emphasized"
          @click="emphasized = !emphasized"
        >
          {{ emphasized ? "关闭强调反馈" : "切换强调反馈" }}
        </button>
        <button type="button" class="minimal-action" disabled>不可用状态 · 示意</button>
        <p>焦点通过清晰描边呈现，不只依赖颜色。</p>
      </div>
      <div class="minimal-motion-panel">
        <span class="minimal-mini-label">180ms / 轻微位置与透明度过渡</span>
        <div
          :key="replayKey"
          class="minimal-motion-element"
          :class="{ 'is-highlighted': emphasized }"
        >
          <span aria-hidden="true">◧</span><strong>元素 A</strong>
          <p aria-live="polite">{{ emphasized ? "强调状态" : "默认呈现" }}</p>
        </div>
        <button type="button" @click="replayKey++">重播过渡 ↻</button>
      </div>
    </div>
    <dialog
      v-if="sample.kind === 'states'"
      ref="dialog"
      class="minimal-dialog"
      aria-labelledby="minimal-dialog-title"
    >
      <p class="minimal-eyebrow">CONTEXT / 浮层示意</p>
      <h3 id="minimal-dialog-title">让补充信息，暂时来到前面。</h3>
      <p>
        轻量表面、细边框与背景弱化共同表达遮挡关系。这里只演示视觉层级，不保存数据，也不代表真实业务必须增加此操作。
      </p>
      <button type="button" @click="dialog?.close()">关闭示意</button>
    </dialog>
  </div>
  <div v-else class="minimal-fallback">
    <h4>{{ sample.title }}</h4>
    <p>{{ sample.description }}</p>
  </div>
</template>
