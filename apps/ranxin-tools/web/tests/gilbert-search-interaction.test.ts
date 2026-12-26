import { afterEach, beforeEach, expect, test } from "bun:test";
import { type EffectScope, effectScope, nextTick, ref } from "vue";
import { useScreenshotSearch } from "../src/tools/GilbertObfuscator/composables/useScreenshotSearch";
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
    this.sent.push(message as SentMsg);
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

  store.start(region.value);
  expect(w.terminated).toBe(true);
  expect(store.dirty.value).toBe(false);
  expect(store.candidates.value.length).toBe(0);
});

test("大图预览期间不锁候选列表，连点切换时忽略过期响应且最后选中的生效", () => {
  const { store, region } = setup();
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

  // 过期响应（index=1）与批次不匹配响应被忽略
  w.emit({ type: "preview", batch: 0, index: 1, image: makeFrame(40, 30, 21) });
  expect(store.previewBusy.value).toBe(true);
  expect(store.preview.value?.data[0]).toBe(10);
  w.emit({ type: "preview", batch: 0, index: 2, image: makeFrame(40, 30, 32) });
  expect(store.previewBusy.value).toBe(false);
  expect(store.preview.value?.data[0]).toBe(32);

  // 键盘步进循环切换（#3 -> #1 -> #3）并沿用当前补白模式
  store.requestPreview(2, true);
  w.emit({ type: "preview", batch: 0, index: 2, image: makeFrame(40, 30, 32) });
  store.stepCandidate(1);
  expect(store.selected.value).toBe(0);
  expect(store.repaired.value).toBe(true);
  store.stepCandidate(-1);
  expect(store.selected.value).toBe(2);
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
  store.refineSpan.value = 20;
  store.refineSelected();
  expect(store.refineBusy.value).toBe(true);
  expect(store.busy.value).toBe(true);
  const refineReq = w.sent[w.sent.length - 1];
  expect(refineReq.type).toBe("refine");
  expect(refineReq.index).toBe(1);
  expect(refineReq.options).toEqual({ span: 20 });

  // 精修中途报错：保留原来那批候选，停止 worker，而不是清空成空白
  w.emit({ type: "error", message: "模拟精修异常" });
  expect(store.error.value).toBe("模拟精修异常");
  expect(store.busy.value).toBe(false);
  expect(store.refineBusy.value).toBe(false);
  expect(store.candidates.value.length).toBe(2);
  expect(w.terminated).toBe(true);
});
