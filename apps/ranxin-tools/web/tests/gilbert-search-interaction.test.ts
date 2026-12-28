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
  expect(store.refineMode.value).toBe("scale");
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
  store.refineMode.value = "scale";
  store.refineSpan.value = 0;
  store.refineSelected();
  expect(resumed.sent.at(-1)).toMatchObject({
    type: "refine",
    index: 1,
    options: { mode: "scale", span: 0 },
  });
});
