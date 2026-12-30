<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, ref, useTemplateRef, watch } from "vue";
import { useRoute } from "vue-router";
import {
  type DashboardCard,
  layoutDashboard,
  layoutDashboardRows,
} from "@/components/desktop/dashboardGrid";
import type { RuleDesign } from "@/types/rules";
import "./RuleDesignGrid.css";

type Tile = DashboardCard & {
  label: string;
  value: string;
  detail?: string;
  kind?: "trend" | "meter" | "list" | "swatch" | "status";
  lines?: readonly string[];
  meter?: number;
};
const fixtures: Record<string, readonly Tile[]> = {
  capacity: [
    {
      key: "temperature",
      size: "2x1",
      label: "机箱温度",
      value: "62 °C",
      detail: "最近 30 分钟",
      kind: "trend",
    },
    { key: "cpu", size: "1x1", label: "CPU", value: "31%", kind: "meter", meter: 31 },
    { key: "memory", size: "1x1", label: "内存", value: "10 / 32 GB", kind: "meter", meter: 31 },
    { key: "queue", size: "1x1", label: "执行队列", value: "03", detail: "2 项运行 · 1 项待处理" },
    {
      key: "network",
      size: "2x1",
      label: "网络吞吐",
      value: "8.4 MB/s",
      detail: "峰值 12.6 MB/s",
      kind: "trend",
    },
    { key: "disk", size: "1x1", label: "磁盘", value: "66%", kind: "meter", meter: 66 },
  ],
  packing: [
    {
      key: "a",
      size: "2x2",
      label: "主图",
      value: "2 × 2",
      detail: "需要较宽图面与图例",
      kind: "trend",
    },
    {
      key: "b",
      size: "1x2",
      label: "旁注",
      value: "1 × 2",
      detail: "按时间读 3 项",
      kind: "list",
      lines: ["08:10 启动", "08:43 完成", "09:02 已归档"],
    },
    {
      key: "c",
      size: "2x1",
      label: "横向对照",
      value: "2 × 1",
      detail: "同维度并列",
      kind: "meter",
      meter: 58,
    },
    { key: "d", size: "1x1", label: "摘要", value: "1 × 1", detail: "一个紧凑事实" },
    { key: "e", size: "1x1", label: "图例", value: "1 × 1", detail: "符号及单位" },
  ],
  overview: [
    {
      key: "cover",
      size: "2x2",
      label: "主成果",
      value: "灯塔建模",
      detail: "海岬 · 第 3 次灰盒核对",
      kind: "swatch",
    },
    {
      key: "milestones",
      size: "1x2",
      label: "接下来",
      value: "2 项",
      kind: "list",
      lines: ["材质方案评审", "调整窗口比例"],
    },
    {
      key: "deliverables",
      size: "2x1",
      label: "交付物",
      value: "模型 · 说明 · 渲染",
      detail: "按用途浏览，不按假进度分类",
    },
    { key: "assets", size: "1x1", label: "已整理资源", value: "12", detail: "总览 + 版本" },
  ],
  library: [
    { key: "s01", size: "1x1", label: "光照标记", value: "01", detail: "界面工具" },
    { key: "s02", size: "1x1", label: "色板浏览", value: "02", detail: "界面工具" },
    { key: "s03", size: "1x1", label: "字体对照", value: "03", detail: "界面工具" },
    { key: "s04", size: "1x1", label: "间距检查", value: "04", detail: "界面工具" },
    { key: "s05", size: "1x1", label: "文档索引", value: "05", detail: "界面工具" },
    { key: "s06", size: "1x1", label: "组件定位", value: "06", detail: "界面工具" },
  ],
  priority: [
    { key: "result", size: "2x2", label: "结果区", value: "", kind: "status" },
    {
      key: "control",
      size: "1x2",
      label: "操作区",
      value: "摘要生成",
      kind: "list",
      lines: ["选择资料 3 份", "输出为纯文本", "操作区不离位"],
    },
    {
      key: "baseline",
      size: "2x1",
      label: "参考信息",
      value: "资料库 A",
      detail: "筛选或重试时保持可见",
    },
  ],
};

const props = defineProps<{ design: RuleDesign }>();
const route = useRoute();
const samples = computed(() => props.design.gallery?.samples ?? []);
const activeId = ref("capacity");
watch(
  () => route.hash,
  (hash) => {
    const id = hash.replace(/^#design-sample-/, "");
    if (Object.hasOwn(fixtures, id)) activeId.value = id;
  },
  { immediate: true },
);
const activeSample = computed(() => samples.value.find((sample) => sample.id === activeId.value));
const items = computed(() => fixtures[activeId.value] ?? []);
const tileByKey = computed(() => new Map(items.value.map((tile) => [tile.key, tile])));
const dark = ref(false);
const motionEnabled = ref(true);
const animationKey = ref(0);
const status = ref("empty");
const resultStates = [
  { id: "empty", label: "空态", title: "尚无结果", detail: "调整右侧选项后再运行示例。" },
  {
    id: "busy",
    label: "读取中",
    title: "正在整理",
    detail: "结果尚未返回，操作区与参考区仍保持原位。",
  },
  {
    id: "ready",
    label: "有结果",
    title: "3 份资料已整理",
    detail: "边界 2 条、实现决策 1 条；前后位置不变。",
  },
] as const;
const result = computed(() => resultStates.find((state) => state.id === status.value));
const host = useTemplateRef<HTMLElement>("host");
const { width: hostWidth } = useElementSize(host);
const viewport = useTemplateRef<HTMLElement>("viewport");
const { width: gridWidth, height: gridHeight } = useElementSize(viewport);
const widthRatio = ref(100);
const viewportHeight = ref(405);
const viewportWidth = computed(() =>
  Math.round(Math.min(hostWidth.value, Math.max(210, (hostWidth.value * widthRatio.value) / 100))),
);
const gap = 10;
const minTile = 144;
const maxTile = 188;
const layout = computed(() =>
  layoutDashboard(items.value, gridWidth.value, {
    minColumnWidth: minTile,
    maxColumnWidth: maxTile,
    gap,
  }),
);
const tileWidth = computed(() => Math.min(maxTile, Math.floor(layout.value.columnWidth)));
const rows = computed(() =>
  layoutDashboardRows(tileWidth.value, gridHeight.value, gap, {
    minHeight: 110,
    maxHeight: maxTile,
  }),
);
const rowSize = computed(() => rows.value.rowHeight);
const measuredRows = computed(() => rows.value.capacity);
const displayTile = computed(() =>
  layout.value.columns === 1 ? Math.floor(gridWidth.value) : tileWidth.value,
);
const gridStyle = computed(() => ({
  "--sample-column-width": layout.value.columns === 1 ? "100%" : `${tileWidth.value}px`,
  "--sample-columns": layout.value.columns,
  "--sample-row": `${rowSize.value}px`,
  "--sample-min-tile": `${minTile}px`,
  "--sample-max-tile": `${maxTile}px`,
  "--sample-gap": `${gap}px`,
}));

function selectSample(id: string) {
  activeId.value = id;
  animationKey.value += 1;
}
</script>

<template>
  <section
    id="design-preview"
    class="grid-study"
    :data-grid-theme="dark ? 'dark' : 'light'"
    :data-grid-motion="motionEnabled ? 'on' : 'off'"
    :style="{ '--sample-motion': `${design.gallery?.motion.transitionMs ?? 150}ms` }"
  >
    <header id="design-reference" class="grid-study__charter">
      <div>
        <p class="grid-study__eyebrow">INTERFACE STUDY / 版式参考</p>
        <h2>{{ design.title }}</h2>
        <p>{{ design.subtitle }}</p>
      </div>
      <aside>
        <span>三项即可说明</span>
        <strong>容量 / 跨度 / 稳定性</strong>
        <p>{{ design.usage?.summary }}</p>
      </aside>
    </header>

    <div class="grid-study__lab">
      <nav class="grid-study__tabs" aria-label="网格样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
          :aria-current="activeId === sample.id ? 'location' : undefined"
          @click.prevent="selectSample(sample.id)"
        >
          <span aria-hidden="true">{{ String(index + 1).padStart(2, "0") }}</span>
          {{ sample.title }}
        </a>
      </nav>
      <div class="grid-study__bar">
        <div class="grid-study__sliders">
          <label>
            <span>模拟容器宽度</span>
            <input v-model.number="widthRatio" type="range" min="22" max="100" step="1">
            <output data-grid-width>{{ viewportWidth }} px</output>
          </label>
          <label>
            <span>模拟容器高度</span>
            <input v-model.number="viewportHeight" type="range" min="240" max="600" step="5">
            <output>{{ viewportHeight }} px</output>
          </label>
        </div>
        <fieldset class="grid-study__toggles" aria-label="样张设置">
          <button type="button" :aria-pressed="dark" @click="dark = !dark">
            {{ dark ? "浅色" : "深色" }}
          </button>
          <button
            type="button"
            :aria-pressed="motionEnabled"
            @click="motionEnabled = !motionEnabled"
          >
            动效{{ motionEnabled ? "开启" : "关闭" }}
          </button>
          <button v-if="activeId === 'priority'" type="button" @click="animationKey++">
            重播反馈
          </button>
        </fieldset>
      </div>

      <div ref="host" class="grid-study__host">
        <section
          v-for="sample in samples"
          v-show="sample.id === activeId"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          tabindex="-1"
        >
          <header class="grid-study__sample-head">
            <div>
              <h3>{{ sample.title }}</h3>
              <p>{{ sample.description }}</p>
            </div>
            <span>依据 {{ sample.basis }}</span>
          </header>
        </section>
        <div v-if="activeSample" class="grid-study__metrics">
          <dl>
            <dt>可用列</dt>
            <dd data-grid-columns>{{ layout.columns }}</dd>
          </dl>
          <dl>
            <dt>可见行容量</dt>
            <dd data-grid-rows>{{ layout.columns === 1 ? "随内容" : measuredRows }}</dd>
          </dl>
          <dl>
            <dt>基础轨道</dt>
            <dd>{{ displayTile }} × {{ layout.columns === 1 ? "自适应" : rowSize }}</dd>
          </dl>
          <dl>
            <dt>示意内容</dt>
            <dd>{{ items.length }} 项</dd>
          </dl>
        </div>
        <fieldset
          class="grid-study__state-controls"
          v-if="activeId === 'priority'"
          aria-label="示例结果状态"
        >
          <button
            v-for="state in resultStates"
            :key="state.id"
            type="button"
            :aria-pressed="status === state.id"
            @click="status = state.id"
          >
            {{ state.label }}
          </button>
        </fieldset>
        <section
          ref="viewport"
          class="grid-study__viewport"
          :aria-label="activeSample?.title ?? '网格示例'"
          :style="{ '--sample-width': `${viewportWidth}px`, height: `${viewportHeight}px` }"
          data-grid-viewport
        >
          <div
            v-show="activeId !== 'library'"
            class="grid-study__board"
            :class="{ 'grid-study__board--single': layout.columns === 1 }"
            :style="gridStyle"
          >
            <template v-for="(placement, index) in layout.cards" :key="placement.key">
              <article
                v-if="tileByKey.get(placement.key)"
                class="grid-study__tile"
                :data-grid-card="placement.key"
                :data-kind="tileByKey.get(placement.key)?.kind"
                :style="{
                  gridColumn: `${placement.column} / span ${placement.width}`,
                  gridRow: `${placement.row} / span ${placement.height}`,
                }"
              >
                <div class="grid-study__tile-head">
                  <span>{{ tileByKey.get(placement.key)?.label }}</span>
                  <code>{{ placement.width }}×{{ placement.height }}</code>
                </div>
                <div
                  v-if="tileByKey.get(placement.key)?.kind === 'status'"
                  :key="status + animationKey"
                  class="grid-study__state"
                  role="status"
                >
                  <strong>{{ result?.title }}</strong>
                  <p>{{ result?.detail }}</p>
                </div>
                <template v-else>
                  <strong>{{ tileByKey.get(placement.key)?.value }}</strong>
                  <svg
                    v-if="tileByKey.get(placement.key)?.kind === 'trend'"
                    viewBox="0 0 280 55"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path d="M0 48H280M0 29H280M0 10H280" class="grid-study__scale" />
                    <path
                      v-if="index === 0"
                      d="M0 43 25 38 48 42 69 21 91 23 122 32 141 27 173 17 194 25 213 9 241 22 261 16 280 18"
                    />
                    <path
                      v-else
                      d="M0 46 31 31 56 35 78 17 101 33 124 30 143 41 172 25 191 17 214 28 241 30 260 13 280 6"
                    />
                  </svg>
                  <div
                    v-else-if="tileByKey.get(placement.key)?.kind === 'meter'"
                    class="grid-study__meter"
                    :style="{ '--fill': `${tileByKey.get(placement.key)?.meter}%` }"
                    aria-hidden="true"
                  />
                  <div
                    v-else-if="tileByKey.get(placement.key)?.kind === 'swatch'"
                    class="grid-study__lighthouse"
                    aria-hidden="true"
                  >
                    <svg viewBox="0 0 280 114" aria-hidden="true">
                      <path
                        d="M0 87 55 70l26 7 83-25 29 8 60-18 27 8v64H0Z"
                        fill="currentColor"
                        opacity=".14"
                      />
                      <path
                        d="M123 63h36l-7-37h-20Zm8-36h23l-3-12h-17Zm-3-13h29L143 3Z"
                        fill="currentColor"
                      />
                      <path
                        d="M4 95h272M37 103h35m38 0h19m31 0h49"
                        stroke="currentColor"
                        opacity=".52"
                      />
                    </svg>
                  </div>
                  <ul v-if="tileByKey.get(placement.key)?.lines?.length">
                    <li v-for="line in tileByKey.get(placement.key)?.lines" :key="line">
                      {{ line }}
                    </li>
                  </ul>
                  <p v-if="tileByKey.get(placement.key)?.detail">
                    {{ tileByKey.get(placement.key)?.detail }}
                  </p>
                </template>
              </article>
            </template>
          </div>
          <div v-if="activeId === 'library'" class="grid-study__library" :style="gridStyle">
            <article
              v-for="tile in items"
              :key="tile.key"
              class="grid-study__tile"
              :data-grid-card="tile.key"
            >
              <div class="grid-study__tile-head">
                <span>{{ tile.detail }}</span><code>{{ tile.value }}</code>
              </div>
              <strong>{{ tile.label }}</strong>
              <p>同构 · 不继承卡片跨度</p>
            </article>
          </div>
        </section>
        <p class="grid-study__footnote">
          {{
            activeId === "library"
              ? "本样张用 CSS 自排；上方容量为统一尺寸参考，实际可按轨道规则回流。"
              : "卡片先按现实内容声明跨度，按行从左到右排列；未使用空间不是占位卡。"
          }}
        </p>
      </div>
    </div>

    <footer id="design-motion" class="grid-study__notes">
      <article>
        <h3>只为反馈动起来</h3>
        <p>{{ design.gallery?.motion.description }}</p>
        <p>拖动不会让卡片逐个飞入；切换结果不改变外框。系统减少动态效果时直接展示完整状态。</p>
      </article>
      <article id="palette">
        <h3>示意配色</h3>
        <p>{{ design.paletteNote }}</p>
        <ul>
          <li v-for="color in design.palette" :key="color.label">
            <span :style="{ backgroundColor: color.value }" />
            {{ color.label }} <code>{{ color.value }}</code>
          </li>
        </ul>
      </article>
      <article id="typography">
        <h3>文字层次</h3>
        <p v-for="type in design.typography" :key="type.label">
          <strong>{{ type.label }}：</strong>{{ type.reason }}
        </p>
      </article>
    </footer>
  </section>
</template>
