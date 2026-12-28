import { afterEach, beforeEach, expect, test } from "bun:test";
import { type EffectScope, effectScope, nextTick, ref } from "vue";
import {
  dragRegion,
  useScreenshotSearch,
} from "../src/tools/GilbertObfuscator/composables/useScreenshotSearch";
import type { Candidate, Frame, Region } from "../src/tools/GilbertObfuscator/screenshotRecovery";

class TestImageData {
  constructor(
    readonly data: Uint8ClampedArray<ArrayBuffer>,
    readonly width: number,
    readonly height: number,
  ) {}
}
(globalThis as { ImageData?: unknown }).ImageData = TestImageData;

type SentMsg = Record<string, unknown>;
class MockWorker {
  static instances: MockWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: SentMsg[] = [];
  terminated = false;
  constructor(
    readonly url: unknown,
    readonly options: unknown,
  ) {
    MockWorker.instances.push(this);
  }
  postMessage(message: unknown) {
    this.sent.push(structuredClone(message) as SentMsg);
  }
  terminate() {
    this.terminated = true;
  }
  emit(msg: unknown) {
    this.onmessage?.({ data: msg } as MessageEvent);
  }
}

const originalWorker = globalThis.Worker;
let scope: EffectScope | undefined;

beforeEach(() => {
  MockWorker.instances = [];
  (globalThis as { Worker: unknown }).Worker = MockWorker;
});
afterEach(() => {
  scope?.stop();
  scope = undefined;
  (globalThis as { Worker: unknown }).Worker = originalWorker;
});

function makeFrame(w: number, h: number, fill = 40): Frame {
  return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(fill) };
}
function makeCandidate(tag: number): Candidate {
  return {
    plan: { sizes: [{ width: 40, height: 30 }], round: -1 },
    score: 10,
    baseline: 50,
    ratio: 0.2 + tag * 0.01,
    coverage: 0.95,
    pairs: 1000,
    likely: tag === 0,
  };
}

function setup() {
  const src = new TestImageData(
    new Uint8ClampedArray(80 * 60 * 4).fill(255),
    80,
    60,
  ) as unknown as ImageData;
  const region = ref<Region>({ x: 0, y: 0, width: 80, height: 60 });
  const applied: ImageData[] = [];
  const activeScope = effectScope();
  scope = activeScope;
  const store = activeScope.run(() => useScreenshotSearch(src, region, (img) => applied.push(img)));
  if (!store) throw new Error("创建截图搜寻状态失败");
  return { store, region, applied };
}

function lastWorker() {
  return MockWorker.instances[MockWorker.instances.length - 1];
}

test("默认全图可直接反向框选，移动选区不越界，拖动框外重新选区", () => {
  const { store, region } = setup();
  const full = region.value;
  const region1 = dragRegion(full, full, { x: 75, y: 50 }, { x: 2, y: 1 });
  expect(region1).toEqual({ x: 2, y: 1, width: 73, height: 49 });
  const moved = dragRegion(full, region1, { x: 5, y: 3 }, { x: 38, y: 40 });
  expect(moved).toEqual({ x: 7, y: 11, width: 73, height: 49 });
  region.value = dragRegion(full, moved, { x: 1, y: 2 }, { x: 71, y: 52 });
  store.fixedPadding.value = true;
  store.padding.value = { left: 3, top: 4, right: 1, bottom: 0 };
  store.start(region.value);
  expect(lastWorker().sent[0]?.options).toMatchObject({
    region: { x: 1, y: 2, width: 70, height: 50 },
    padding: { left: 3, top: 4, right: 1, bottom: 0 },
  });
});

test("参数或框选改动只标记 dirty 并保留旧候选，重新搜寻才替换列表", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  expect(store.busy.value).toBe(true);
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: [makeCandidate(0), makeCandidate(1)],
    thumbs: [makeFrame(40, 30), null],
  });
  expect(store.busy.value).toBe(false);
  expect(store.candidates.value.length).toBe(2);
  expect(store.dirty.value).toBe(false);
  expect(store.previewBusy.value).toBe(true);
  // 自动请求第 0 张大图后完成
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 11) });
  expect(store.previewBusy.value).toBe(false);

  store.maxPadding.value = 32;
  region.value = { x: 1, y: 2, width: 70, height: 50 };
  await nextTick();
  expect(store.dirty.value).toBe(true);
  expect(store.candidates.value.length).toBe(2);
  expect(store.thumbs.value[0]).not.toBeNull();
  expect(w.terminated).toBe(false);

  store.manualTarget.value = true;
  store.targetWidth.value = 6000;
  store.targetHeight.value = 6000;
  store.start(region.value);
  expect(store.error.value).toContain("1000 万像素");
  expect(store.candidates.value.length).toBe(2);
  expect(w.terminated).toBe(false);
  store.manualTarget.value = false;
  store.start(region.value);
  expect(w.terminated).toBe(true);
  expect(store.dirty.value).toBe(false);
  expect(store.candidates.value.length).toBe(0);
});

test("大图预览期间不锁候选列表，连点切换时忽略过期响应且最后选中的生效", () => {
  const { store, region, applied } = setup();
  store.start(region.value);
  const w = lastWorker();
  const list = [makeCandidate(0), makeCandidate(1), makeCandidate(2)];
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: list,
    thumbs: [null, null, null],
  });
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 10) });

  // 连点 #2 然后 #3：previewBusy 期间 active/busy 仍为 false，卡片不禁用
  store.requestPreview(1);
  expect(store.previewBusy.value).toBe(true);
  expect(store.active.value).toBe(false);
  expect(store.busy.value).toBe(false);
  store.requestPreview(2);
  expect(store.selected.value).toBe(2);
  store.apply();
  expect(applied).toHaveLength(0);
  const canvas = {
    toBlob() {
      throw new Error("预览期间不应下载旧图");
    },
  };
  store.downloadPreview(canvas as unknown as HTMLCanvasElement);

  // 过期响应（index=1）与批次不匹配响应被忽略
  w.emit({ type: "preview", batch: 0, index: 1, image: makeFrame(40, 30, 21) });
  expect(store.previewBusy.value).toBe(true);
  expect(store.preview.value?.data[0]).toBe(10);
  w.emit({ type: "preview", batch: 0, index: 2, image: makeFrame(40, 30, 32) });
  expect(store.previewBusy.value).toBe(false);
  expect(store.preview.value?.data[0]).toBe(32);
  store.apply();
  expect(applied[0]?.data[0]).toBe(32);

  // 键盘步进循环切换（#3 -> #1 -> #3）并沿用当前补白模式
  store.requestPreview(2, true);
  w.emit({ type: "preview", batch: 0, index: 2, image: makeFrame(40, 30, 32) });
  expect(store.previewBusy.value).toBe(true);
  w.emit({ type: "preview", batch: 0, index: 2, repair: true, image: makeFrame(40, 30, 33) });
  expect(store.preview.value?.data[0]).toBe(33);
  store.stepCandidate(1);
  expect(store.selected.value).toBe(0);
  expect(store.repaired.value).toBe(true);
  store.stepCandidate(-1);
  expect(store.selected.value).toBe(2);
});

test("等比递增传递小数参数，按倍率展示并选中评分最优项", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: [makeCandidate(0)],
    thumbs: [null],
  });
  store.refineMode.value = "ratio";
  store.refineRange.value = { start: 3.7, end: 3.9, step: 0.1 };
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({
    type: "refine",
    options: { mode: "ratio", range: { start: 3.7, end: 3.9, step: 0.1 } },
  });
  const candidates = [3.7, 3.8, 3.9].map((dimensionFactor, i) => ({
    ...makeCandidate(i),
    dimensionFactor,
    preferred: i === 1,
  }));
  w.emit({ type: "results", batch: 1, kind: "refine", candidates, thumbs: [null, null, null] });
  expect(store.candidates.value.map((c) => c.dimensionFactor)).toEqual([3.7, 3.8, 3.9]);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 1 });
});

test("默认评分前 20 与每档最佳切换共用原始索引，翻页、再精修和返回保持选中项", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const list = Array.from({ length: 23 }, (_, i) => makeCandidate(i));
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: list,
    thumbs: list.map(() => null),
  });
  expect(store.visibleIndices.value).toHaveLength(20);
  store.setExpanded(true);
  expect(store.visibleIndices.value).toHaveLength(23);
  store.refineSelected();
  const candidates = list.map((c, i) => ({
    ...c,
    dimensionFactor: i < 20 ? 3 : 23 - i,
    levelBest: i === 0 || i > 19,
    globalRank: i < 20 ? i + 1 : undefined,
    preferred: i === 0,
  }));
  candidates[20].dimensionFactor = 4;
  w.emit({ type: "results", batch: 1, kind: "refine", candidates, thumbs: list.map(() => null) });
  expect(store.visibleIndices.value).toHaveLength(20);
  store.stepCandidate(-1);
  expect(store.selected.value).toBe(19);
  store.setExpanded(true);
  expect(store.visibleIndices.value).toEqual([22, 21, 0, 20]);
  expect(store.selected.value).toBe(0);
  store.stepCandidate(1);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 20 });
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({ type: "refine", index: 20 });
  w.emit({
    type: "results",
    batch: 2,
    kind: "refine",
    candidates: [makeCandidate(0)],
    thumbs: [null],
  });
  store.goBackBatch();
  expect(store.expanded.value).toBe(true);
  expect(store.selected.value).toBe(20);
  store.setExpanded(false);
  expect(store.selected.value).toBe(0);
  expect(w.sent.filter((m) => m.type === "refine")).toHaveLength(2);
});

test("首轮候选按综合评分全量排序后截前20，而不是先截取或按原始色差排序", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const candidates = Array.from({ length: 23 }, (_, i) => ({
    ...makeCandidate(22 - i),
    score: i + 1,
  }));
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates,
    thumbs: candidates.map(() => null),
  });
  expect(store.visibleIndices.value).toEqual(Array.from({ length: 20 }, (_, i) => 22 - i));
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 22 });
  store.setExpanded(true);
  expect(store.visibleIndices.value).toEqual(Array.from({ length: 23 }, (_, i) => 22 - i));
  store.stepCandidate(1);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 21 });
});

test("乱序候选消息按全局名次排列，选择、预览和缩略图保留原始 Worker 索引", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const ranked = [
    { ...makeCandidate(1), dimensionFactor: 2, rankingScore: 0.3, globalRank: 2, score: 7 },
    { ...makeCandidate(2), dimensionFactor: 3, rankingScore: 0.8, levelBest: true, score: 2 },
    {
      ...makeCandidate(3),
      dimensionFactor: 1,
      rankingScore: 0.2,
      globalRank: 1,
      preferred: true,
      levelBest: true,
      score: 9,
    },
  ];
  w.emit({
    type: "results",
    batch: 0,
    kind: "refine",
    candidates: ranked,
    thumbs: [null, null, null],
  });
  expect(store.visibleIndices.value).toEqual([2, 0]);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 2 });
  store.stepCandidate(1);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 0 });
  store.setExpanded(true);
  expect(store.visibleIndices.value).toEqual([2, 1]);
  store.setExpanded(false);
  expect(store.visibleIndices.value).toEqual([2, 0]);
});

test("精修选中首项后切批与退回均重新渲染，禁止沿用相同序号的旧大图", () => {
  const { store, region, applied } = setup();
  store.start(region.value);
  const w = lastWorker();
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: [makeCandidate(0)],
    thumbs: [makeFrame(10, 10, 23)],
  });
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 11) });
  store.refineSelected();
  w.emit({
    type: "results",
    batch: 1,
    kind: "refine",
    candidates: [makeCandidate(1)],
    thumbs: [null],
  });
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 0 });
  expect(store.preview.value).toBeNull();
  store.apply();
  expect(applied).toHaveLength(0);
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 22) });
  store.apply();
  expect(applied[0]?.data[0]).toBe(22);
  store.goBackBatch();
  expect(w.sent.at(-2)).toMatchObject({ type: "restore", batch: 0, missingThumbs: [] });
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 0 });
  expect(store.thumbs.value[0]?.data[0]).toBe(23);
  expect(store.preview.value).toBeNull();
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 22) });
  expect(store.preview.value).toBeNull();
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 11) });
  store.apply();
  expect(applied[1]?.data[0]).toBe(11);
});

test("连续精修超过八批后返回上一步，保留对应候选和先前选中的序号", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  for (let batch = 0; batch <= 9; batch++) {
    if (batch) store.refineSelected();
    w.emit({
      type: "results",
      batch,
      kind: batch ? "refine" : "search",
      candidates: [makeCandidate(batch), makeCandidate(batch + 1)],
      thumbs: [null, makeFrame(5, 5, batch)],
    });
    store.requestPreview(1, true);
  }
  for (let batch = 8; batch >= 2; batch--) {
    store.goBackBatch();
    expect(w.sent.at(-2)).toMatchObject({ type: "restore", batch, missingThumbs: [0] });
    expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 1, repair: true });
    expect(store.thumbs.value[1]?.data[0]).toBe(batch);
  }
  expect(store.canGoBack.value).toBe(false);
});

test("缩略图流式回传按批次过滤，定向精修发送选中候选参数，错误时保留已有候选", () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  w.emit({
    type: "results",
    batch: 0,
    kind: "search",
    candidates: [makeCandidate(0), makeCandidate(1)],
    thumbs: [null, null],
  });
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 1) });
  // 其他批次的缩略图忽略
  w.emit({ type: "thumb", batch: 9, index: 0, image: makeFrame(10, 10, 99) });
  expect(store.thumbs.value[0]).toBeNull();
  w.emit({ type: "thumb", batch: 0, index: 1, image: makeFrame(12, 8, 77) });
  expect(store.thumbs.value[1]?.data[0]).toBe(77);

  store.requestPreview(1);
  expect(store.refineMode.value).toBe("ratio");
  expect(store.adjustEdges.value).toBe(true);
  expect(store.refineSpan.value).toBe(3);
  store.refineMode.value = "edges";
  store.refineSpan.value = 20;
  store.refineSelected();
  expect(store.refineBusy.value).toBe(true);
  expect(store.busy.value).toBe(true);
  const refineReq = w.sent[w.sent.length - 1];
  expect(refineReq.type).toBe("refine");
  expect(refineReq.index).toBe(1);
  expect(refineReq.options).toEqual({ mode: "edges", span: 20 });

  // 精修中途报错：保留原来那批候选，停止 worker，而不是清空成空白
  w.emit({ type: "error", message: "模拟精修异常" });
  expect(store.error.value).toBe("模拟精修异常");
  expect(store.busy.value).toBe(false);
  expect(store.refineBusy.value).toBe(false);
  expect(store.candidates.value.length).toBe(2);
  expect(w.terminated).toBe(true);
  expect(store.preview.value).toBeNull();
  region.value = { x: 5, y: 2, width: 60, height: 42 };
  store.requestPreview(1);
  const resumed = lastWorker();
  expect(resumed).not.toBe(w);
  expect(resumed.sent[0]).toMatchObject({
    type: "restore",
    batch: 0,
    source: { options: { region: { x: 0, y: 0, width: 80, height: 60 } } },
    missingThumbs: [0],
  });
  expect(resumed.sent[1]?.type).toBe("preview");
  resumed.emit({ type: "preview", batch: 0, index: 1, image: makeFrame(40, 30, 77) });
  expect(store.preview.value?.data[0]).toBe(77);
  store.refineMode.value = "ratio";
  store.adjustEdges.value = false;
  store.refineSelected();
  expect(resumed.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 1,
    options: { mode: "ratio", adjustEdges: false, range: { start: 0.5, end: 6, step: 0.1 } },
  });
});

function emitBatch(
  worker: MockWorker,
  candidates: Candidate[],
  batch = 0,
  kind: "search" | "refine" = "search",
) {
  worker.emit({
    type: "results",
    batch,
    kind,
    candidates,
    thumbs: candidates.map(() => null),
  });
}

function emitBackground(worker: MockWorker, request: SentMsg, fill: number | null) {
  worker.emit({
    ...request,
    image: fill === null ? null : makeFrame(40, 30, fill),
  });
}

async function nextWarm(worker: MockWorker, skipped = 0) {
  for (let i = 0; i < 100; i++) {
    const requests = worker.sent.filter((msg) => msg.purpose === "warm");
    if (requests[skipped]) return requests[skipped];
    await Bun.sleep(10);
  }
  throw new Error("未观察到相邻候选预热");
}

test("仅发起精修时锁定选择作为比较基准，首次及新搜索不借用别的批次", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const candidates = [
    makeCandidate(0),
    { ...makeCandidate(1), plan: { ...makeCandidate(1).plan, sizes: [{ width: 42, height: 32 }] } },
  ];
  emitBatch(w, candidates);
  expect(store.canCompare.value).toBe(false);
  store.toggleComparison();
  expect(store.comparisonMode.value).toBe(false);
  store.requestPreview(1, true);
  store.refineSelected();
  emitBatch(w, [makeCandidate(0), makeCandidate(2)], 1, "refine");
  expect(store.canCompare.value).toBe(true);
  store.toggleComparison();
  await nextTick();
  const old = w.sent.at(-1);
  if (!old) throw new Error("未发送基准重绘");
  expect(old).toMatchObject({
    type: "background-preview",
    purpose: "compare",
    plan: { sizes: [{ width: 42, height: 32 }] },
    repair: true,
    region: { x: 0, y: 0, width: 80, height: 60 },
  });
  emitBackground(w, old, 41);
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 52) });
  expect(store.comparisonImage.value?.data[0]).toBe(41);
  expect(store.comparisonLabel).toBe("精修基准");
  expect(store.canCompareDirection.value).toBe(true);
  store.requestPreview(1);
  w.emit({ type: "preview", batch: 1, index: 1, image: makeFrame(40, 30, 62) });
  expect(store.comparisonImage.value?.data[0]).toBe(41);
  store.refineMode.value = "comparison";
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 1,
    options: { mode: "comparison", reference: { sizes: [{ width: 42, height: 32 }] } },
  });
  emitBatch(w, [makeCandidate(0)], 2, "refine");
  await nextTick();
  expect(store.comparisonImage.value?.data[0]).toBe(62);
  store.start(region.value);
  emitBatch(lastWorker(), [makeCandidate(0)]);
  expect(store.canCompare.value).toBe(false);
  expect(store.canCompareDirection.value).toBe(false);
});

test("未确认比较或无几何差或方向不一致不可按对比方向执行", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  emitBatch(w, [makeCandidate(0)]);
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 1) });
  store.refineMode.value = "comparison";
  store.refineSelected();
  expect(store.error.value).toContain("对比");
  expect(store.busy.value).toBe(false);
  store.refineMode.value = "ratio";
  store.refineSelected();
  emitBatch(
    w,
    [makeCandidate(0), { ...makeCandidate(1), plan: { ...makeCandidate(1).plan, round: 1 } }],
    1,
    "refine",
  );
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 2) });
  store.toggleComparison();
  await nextTick();
  expect(store.directionError.value).toContain("相同");
  store.requestPreview(1);
  w.emit({ type: "preview", batch: 1, index: 1, image: makeFrame(40, 30, 3) });
  expect(store.directionError.value).toContain("方向");
  expect(store.canCompareDirection.value).toBe(false);
  store.goBackBatch();
  expect(store.canCompare.value).toBe(false);
});

test("只预热当前可见顺序的相邻两张，命中不会重复渲染也不会换掉当前预览", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const candidates = [0, 1, 2, 3, 4].map((i) => ({
    ...makeCandidate(i),
    plan: { ...makeCandidate(i).plan, round: i + 1 },
  }));
  emitBatch(w, candidates);
  store.requestPreview(2);
  w.emit({ type: "preview", batch: 0, index: 2, image: makeFrame(40, 30, 20) });
  const after = await nextWarm(w);
  expect(after).toMatchObject({ plan: { round: 4 }, repair: false });
  expect(w.sent.filter((msg) => msg.purpose === "warm")).toHaveLength(1);
  emitBackground(w, after, 30);
  expect(store.preview.value?.data[0]).toBe(20);
  const before = await nextWarm(w, 1);
  expect(before).toMatchObject({ plan: { round: 2 }, repair: false });
  emitBackground(w, before, 10);
  await Bun.sleep(160);
  expect(w.sent.filter((msg) => msg.purpose === "warm")).toHaveLength(2);

  const count = w.sent.filter((msg) => msg.type === "preview").length;
  store.requestPreview(3);
  expect(store.preview.value?.data[0]).toBe(30);
  expect(store.previewBusy.value).toBe(false);
  expect(w.sent.filter((msg) => msg.type === "preview")).toHaveLength(count);
  expect(store.canCompare.value).toBe(false);
});

test("快速换图时前台请求不等待无关预热，旧预热不能覆盖下批同序号", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const candidates = [makeCandidate(0), makeCandidate(1), makeCandidate(2)];
  emitBatch(w, candidates);
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 20) });
  const warm = await nextWarm(w);
  store.requestPreview(2);
  expect(w.sent.at(-1)).toMatchObject({ type: "preview", index: 2 });
  store.refineSelected();
  emitBatch(w, [makeCandidate(0), makeCandidate(1)], 1, "refine");
  emitBackground(w, warm, 77);
  expect(store.preview.value).toBeNull();
  expect(store.previewBusy.value).toBe(true);
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 24) });
  expect(store.preview.value?.data[0]).toBe(24);
});

test("普通精修自动选回起点时按对比方向自然选中有差异的候选；连续精修保留方向但不改变比较基准", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const a = makeCandidate(0);
  const b = {
    ...makeCandidate(1),
    plan: { ...makeCandidate(1).plan, sizes: [{ width: 42, height: 32 }] },
  };
  const c = {
    ...makeCandidate(2),
    plan: { ...makeCandidate(2).plan, sizes: [{ width: 44, height: 34 }] },
  };
  const show = (batch: number, index: number, fill: number) =>
    w.emit({ type: "preview", batch, index, image: makeFrame(40, 30, fill) });
  emitBatch(w, [a]);
  show(0, 0, 10);
  store.refineSelected();
  emitBatch(w, [a, b, c], 1, "refine");
  show(1, 0, 10);
  store.toggleComparison();
  await nextTick();
  expect(store.directionError.value).toContain("相同");
  expect(store.canChooseDirection.value).toBe(true);
  expect(store.directionHint.value).toContain("选取");
  const refineCount = w.sent.filter((m) => m.type === "refine").length;
  store.chooseDirectionMode();
  expect(store.selected.value).toBe(1);
  expect(store.refineMode.value).toBe("comparison");
  expect(store.canCompareDirection.value).toBe(false);
  expect(w.sent.filter((m) => m.type === "refine").length).toBe(refineCount);
  show(1, 1, 20);
  expect(store.canCompareDirection.value).toBe(true);
  expect(store.comparisonImage.value?.data[0]).toBe(10);
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 1,
    options: { mode: "comparison", reference: a.plan },
  });
  emitBatch(w, [{ ...b, preferred: true }, c], 2, "refine");
  show(2, 0, 20);
  await nextTick();
  expect(store.comparisonImage.value?.data[0]).toBe(20);
  expect(store.canCompareDirection.value).toBe(true);
  expect(store.directionHint.value).toContain("沿用");
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 0,
    options: { mode: "comparison", reference: a.plan },
  });
  emitBatch(w, [{ ...b, preferred: true }, c], 3, "refine");
  show(3, 0, 20);
  await nextTick();
  expect(store.comparisonImage.value?.data[0]).toBe(20);
  expect(store.canCompareDirection.value).toBe(true);
  store.requestPreview(1);
  show(3, 1, 30);
  expect(store.directionHint.value).not.toContain("沿用");
  store.refineSelected();
  expect(w.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 1,
    options: { mode: "comparison", reference: b.plan },
  });
});

test("自动结果若没有任何不同几何，不捏造方向且提示调整普通精修", async () => {
  const { store, region } = setup();
  store.start(region.value);
  const w = lastWorker();
  const a = makeCandidate(0);
  emitBatch(w, [a]);
  w.emit({ type: "preview", batch: 0, index: 0, image: makeFrame(40, 30, 11) });
  store.refineSelected();
  emitBatch(w, [a], 1, "refine");
  w.emit({ type: "preview", batch: 1, index: 0, image: makeFrame(40, 30, 11) });
  store.toggleComparison();
  await nextTick();
  expect(store.canChooseDirection.value).toBe(false);
  expect(store.directionHint.value).toContain("扩大普通精修");
  store.chooseDirectionMode();
  expect(store.refineMode.value).toBe("ratio");
  expect(store.canCompareDirection.value).toBe(false);
});
