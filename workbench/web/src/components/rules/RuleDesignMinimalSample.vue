<script setup lang="ts">
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

type Sample = NonNullable<RuleDesign["gallery"]>["samples"][number];
defineProps<{ sample: Sample }>();

const records = [
  { id: "N-027", name: "玄武岩薄片", place: "北岸岬角", state: "review" },
  { id: "N-029", name: "细砂岩切面", place: "东侧岩壁", state: "review" },
  { id: "N-031", name: "火山灰层样", place: "北岸二号剖面", state: "review" },
  { id: "N-028", name: "灰岩样本", place: "东侧岩壁", state: "ready" },
  { id: "N-030", name: "贝壳沉积", place: "近岸潮线", state: "ready" },
  { id: "N-032", name: "石英砂", place: "南岸沙坝", state: "ready" },
] as const;
const groups = [
  { key: "review", label: "待复核" },
  { key: "ready", label: "已入库" },
] as const;
const filter = ref<"all" | "review">("all");
const displayedGroups = computed(() =>
  groups
    .filter((group) => filter.value === "all" || group.key === filter.value)
    .map((group) => ({ ...group, entries: records.filter((entry) => entry.state === group.key) })),
);
const reviewCount = computed(() => records.filter((entry) => entry.state === "review").length);

const routes = [
  { key: "checked", condition: "已核对", outcome: "进入标本复核", detail: "登记信息完整" },
  {
    key: "missing",
    condition: "未核对",
    outcome: "待补采样记录",
    detail: "保留原登记，不直接入库",
  },
] as const;
const routeIndex = ref(1);
const activeRoute = computed(() => routes[routeIndex.value] ?? routes[0]);

const metrics = [
  { title: "单份耗时", values: ["6 分钟", "12 分钟"] },
  { title: "照片覆盖", values: ["1 个视角", "3 个视角"] },
  { title: "实体比例尺", values: ["未放置", "已放置"] },
] as const;
const methods = [
  { key: "camera", name: "手持近摄", detail: "只需记录正面特征时，先留一张可核对的照片。" },
  {
    key: "stand",
    name: "台架固定",
    detail: "需要回看大小与侧面结构时，保留同一光照下的多个方向。",
  },
] as const;
const method = ref(1);
const activeMethod = computed(() => methods[method.value] ?? methods[0]);

const mode = ref<"summary" | "evidence">("summary");
const detailCopy = computed(() =>
  mode.value === "summary"
    ? { title: "玄武岩薄片", body: "正面可见细小气孔，断面结构尚未确认。" }
    : { title: "正面观察 · 记录范围", body: "一张正面近摄照片。未拍摄侧面，也未放置实体比例尺。" },
);
const dialog = ref<HTMLDialogElement | null>(null);
const replayKey = ref(0);
const paused = ref(false);
function openDialog(): void {
  if (dialog.value && !dialog.value.open) dialog.value.showModal();
}
function replay(): void {
  paused.value = false;
  replayKey.value += 1;
}
</script>

<template>
  <div v-if="sample.kind === 'overview'" class="min-overview">
    <div class="min-overview-key">
      <p class="min-overline">北岸标本库 / 本批登记</p>
      <h4>馆藏交接</h4>
      <div class="min-big-figure">
        <output>{{ String(reviewCount).padStart(2, "0") }}</output>
        <span>项待复核 <small>共 {{ records.length }} 条登记</small></span>
      </div>
      <p>从待复核样本开始。完成地点和照片记录核对，再进入正式编目。</p>
      <p class="min-data-mark"><span aria-hidden="true" /> 教学样本 · 非实时</p>
    </div>
    <div class="min-ledger">
      <div class="min-bar">
        <h5>本批记录</h5>
        <fieldset class="min-segment" aria-label="本批记录筛选">
          <button type="button" :aria-pressed="filter === 'all'" @click="filter = 'all'">
            全部
          </button>
          <button type="button" :aria-pressed="filter === 'review'" @click="filter = 'review'">
            待复核
          </button>
        </fieldset>
      </div>
      <section v-for="group in displayedGroups" :key="group.key" class="min-ledger-group">
        <h6>
          <span :class="`min-dot min-dot-${group.key}`" aria-hidden="true" />{{ group.label
          }}<span class="min-mono">{{ group.entries.length }} 条</span>
        </h6>
        <ul>
          <li v-for="record in group.entries" :key="record.id">
            <code>{{ record.id }}</code><span>{{ record.name }}</span
            ><span>{{ record.place }}</span>
          </li>
        </ul>
      </section>
    </div>
  </div>

  <div v-else-if="sample.kind === 'relations'" class="min-scene min-relation">
    <header class="min-scene-intro">
      <p class="min-overline">登记路径 / 条件而非等级</p>
      <h4>地点核对后，走哪一步？</h4>
      <p>示意前提：只有地点核对过的记录进入复核，其余先补记录。这不是工作台的实际审批流程。</p>
    </header>
    <figure class="min-graph" aria-label="采样地点核对路线">
      <div class="min-node">
        <span>01</span><strong>收到标本登记</strong><small>已有样本编号</small>
      </div>
      <span class="min-graph-arrow" aria-hidden="true">→</span>
      <div class="min-node min-node-check">
        <span>02</span><strong>采样地点核对</strong><small>按核对结果分流</small>
      </div>
      <span class="min-branch-arrow" aria-hidden="true"><i /><i /></span>
      <fieldset class="min-branches" aria-label="选择要查看的条件">
        <button
          v-for="(route, index) in routes"
          :key="route.key"
          type="button"
          :aria-pressed="index === routeIndex"
          @click="routeIndex = index"
        >
          <span>{{ route.condition }}</span><strong>{{ route.outcome }}</strong
          ><small>{{ route.detail }}</small>
        </button>
      </fieldset>
    </figure>
    <p class="min-inline-note" aria-live="polite">
      <strong>当前路径</strong>{{ activeRoute.condition }} → {{ activeRoute.outcome }}
    </p>
  </div>

  <div v-else-if="sample.kind === 'comparison'" class="min-scene min-comparison">
    <header class="min-scene-intro">
      <p class="min-overline">标本 N-027 / 拍摄对照</p>
      <h4>两种记录方式，差在哪？</h4>
      <p>同一标本、同一光照，所有耗时与照片数量均为教学示意，不作性能结论。</p>
    </header>
    <table class="min-comparison-table">
      <caption class="min-sr-only">
        手持近摄与台架固定的记录维度
      </caption>
      <thead>
        <tr>
          <th scope="col">维度</th>
          <th
            v-for="(item, index) in methods"
            :key="item.key"
            scope="col"
            :data-chosen="method === index"
          >
            <button type="button" :aria-pressed="method === index" @click="method = index">
              <span>{{ item.name }}</span><span class="min-radio" aria-hidden="true" />
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="metric in metrics" :key="metric.title">
          <th scope="row">{{ metric.title }}</th>
          <td v-for="(value, index) in metric.values" :key="value" :data-chosen="method === index">
            {{ value }}
          </td>
        </tr>
      </tbody>
    </table>
    <p class="min-inline-note" aria-live="polite">
      <strong>{{ activeMethod.name }}</strong>{{ activeMethod.detail }}
    </p>
  </div>

  <div v-else-if="sample.kind === 'reading'" class="min-scene min-reading">
    <aside class="min-archive-index" aria-label="资料索引">
      <p class="min-overline">观察档案</p>
      <p class="min-accession min-mono">N-027</p>
      <dl>
        <div>
          <dt>采样区域</dt>
          <dd>北岸岬角</dd>
        </div>
        <div>
          <dt>观察面</dt>
          <dd>正面</dd>
        </div>
        <div>
          <dt>登记状态</dt>
          <dd>待复核</dd>
        </div>
      </dl>
    </aside>
    <article class="min-archive-article">
      <p class="min-overline">北岸岬角 / 岩石样本</p>
      <h4>玄武岩薄片的表面记录</h4>
      <p class="min-article-lede">
        正面可见细小气孔，沿边缘更密集。本次只归档表面观察，不据照片判断内部结构。
      </p>
      <p>
        拍摄在漫射光下进行。薄片保持平放，靠外侧的暗部保留原样；右缘的浅色颗粒留待复核，未把它写作矿物鉴定结论。
      </p>
      <p class="min-limit">
        <strong>尚未确认</strong>没有侧面照片与实体比例尺，不能据此判断断面或量出气孔直径。
      </p>
      <details class="min-detail">
        <summary>展开原始观察条件</summary>
        <dl>
          <div>
            <dt>照明</dt>
            <dd>漫射光，单一光源</dd>
          </div>
          <div>
            <dt>构图</dt>
            <dd>正面近摄，标本平放</dd>
          </div>
          <div>
            <dt>缺项</dt>
            <dd>侧面照片、实体比例尺</dd>
          </div>
        </dl>
      </details>
    </article>
  </div>

  <div v-else-if="sample.kind === 'states'" class="min-scene min-states">
    <header class="min-scene-intro">
      <p class="min-overline">只读操作 / 标本 N-027</p>
      <h4>切换查看内容，而不改档案</h4>
      <p>按 Tab 可检查焦点。选中状态有文字线索，禁用控件保留明确原因。</p>
    </header>
    <div class="min-state-workspace">
      <div class="min-state-controls">
        <fieldset class="min-segment" aria-label="选择档案视图">
          <button type="button" :aria-pressed="mode === 'summary'" @click="mode = 'summary'">
            概况
          </button>
          <button type="button" :aria-pressed="mode === 'evidence'" @click="mode = 'evidence'">
            观察依据
          </button>
        </fieldset>
        <div class="min-actions">
          <button type="button" class="min-button min-primary" @click="openDialog">
            预览档案 ↗
          </button>
          <button type="button" class="min-button" disabled>提交复核</button>
        </div>
        <p>提交复核不可用：本样张不对任何记录写入。</p>
      </div>
      <div class="min-state-demo" :data-paused="paused">
        <div :key="mode + replayKey" class="min-feedback" aria-live="polite">
          <p class="min-overline">{{ mode === "summary" ? "选择：概况" : "选择：观察依据" }}</p>
          <h5>{{ detailCopy.title }}</h5>
          <p>{{ detailCopy.body }}</p>
        </div>
        <div class="min-actions min-motion-controls">
          <button type="button" class="min-button" @click="replay">重播反馈</button>
          <button type="button" class="min-button" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>
    </div>
    <dialog ref="dialog" class="min-dialog" aria-labelledby="min-dialog-title">
      <p class="min-overline">档案预览 / N-027</p>
      <h5 id="min-dialog-title">{{ detailCopy.title }}</h5>
      <p>{{ detailCopy.body }}</p>
      <button type="button" class="min-button min-primary" @click="dialog?.close()">
        关闭预览
      </button>
    </dialog>
  </div>
</template>
