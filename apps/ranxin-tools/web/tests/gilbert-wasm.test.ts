import { expect, test } from "bun:test";
import { effectScope, ref, shallowRef, watch } from "vue";
import { useAutoSearch } from "../src/tools/GilbertObfuscator/composables/useAutoSearch";
import {
  buildConnectionMap,
  buildPermutation,
  connectionSmoothness,
  permutePixels,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";
import { createEngine, search } from "../src/tools/GilbertObfuscator/engine";

const module = await WebAssembly.compile(
  await Bun.file(
    new URL("../src/tools/GilbertObfuscator/gilbert.wasm", import.meta.url),
  ).arrayBuffer(),
);
class Pixels {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}
(globalThis as { ImageData?: unknown }).ImageData = Pixels;
function fixture(w: number, h: number) {
  const engine = createEngine(new WebAssembly.Instance(module), w, h);
  const src = new Uint32Array(w * h);
  for (let i = 0; i < src.length; i++) src[i] = 0xff000000 + Math.floor(i / w) * 256 + (i % w);
  function prepare(data: Uint32Array) {
    const image = new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer), w, h);
    engine.prepare(image);
    return image;
  }
  return { src, engine, prepare };
}
test("横竖小图与手算的 Gilbert 前移四步结果一致", () => {
  // 3×2 的曲线顺序为 0,3,4,5,2,1，转置到 2×3 后为 0,1,3,5,4,2。
  // 光栅像素以自身编号为值，按 round(6 × 0.618...) 独立列出预期结果。
  for (const [width, height, expected] of [
    [3, 2, [4, 3, 0, 5, 2, 1]],
    [2, 3, [3, 5, 1, 4, 0, 2]],
  ] as const) {
    const { engine, prepare } = fixture(width, height);
    const original = Uint32Array.of(0, 1, 2, 3, 4, 5);
    prepare(original);
    expect([...new Uint32Array(engine.render(1).data.buffer)]).toEqual([...expected]);
    prepare(Uint32Array.from(expected));
    expect(new Uint32Array(engine.render(-1).data.buffer)).toEqual(original);
  }
});

test("WASM 置换与色差逐项匹配原 JS 参考实现", () => {
  for (const [w, h] of [
    [1, 1],
    [2, 2],
    [1, 23],
    [37, 1],
    [8, 8],
    [33, 49],
    [72, 31],
    [201, 202],
  ]) {
    const { engine, src, prepare } = fixture(w, h);
    const perm = buildPermutation(w, h);
    const image = prepare(src);
    expect(engine.score(0)).toBe(connectionSmoothness(image, buildConnectionMap(perm)));
    for (const dir of [-1, 1]) {
      expect(new Uint32Array(engine.render(dir).data.buffer)).toEqual(
        permutePixels(src, perm, dir < 0),
      );
    }
  }
});
test("正反向均可找到多轮移位的原图，继续不会返回已拒绝的位置", () => {
  const { engine, src, prepare } = fixture(123, 87);
  const perm = buildPermutation(123, 87);
  for (const rounds of [-50, -7, -1, 0, 1, 7, 50]) {
    let data: Uint32Array = src;
    for (let i = 0; i < Math.abs(rounds); i++) data = permutePixels(data, perm, rounds < 0);
    prepare(data);
    const results = [...search(engine, false)];
    expect(results.at(-1)?.checked).toBe(100);
    const match = results.find((r) => r.found);
    expect(match?.position).toBe(rounds === 0 ? 0 : -rounds);
    expect(new Uint32Array(engine.render(match?.position ?? 0).data.buffer)).toEqual(src);
    expect(new Set(results.map((r) => r.position)).size).toBe(results.length);
  }
});
test("短周期不重复，纯色不误报", () => {
  const { engine, src, prepare } = fixture(2, 2);
  prepare(src.fill(0));
  expect([...search(engine, false)]).toEqual([
    { checked: 1, position: -1, score: 0, found: false, more: false },
  ]);
});

test("大图抽样能识别参考实现混淆后的原图", () => {
  const w = 1024,
    h = 768;
  const { engine, src, prepare } = fixture(w, h);
  for (let i = 0; i < src.length; i++)
    src[i] = 0xff000000 + ((i % w) >> 2) + (Math.floor(i / w) >> 2) * 256;
  prepare(permutePixels(src, buildPermutation(w, h), false));
  const match = search(engine, false).next().value;
  expect(match).toMatchObject({ position: -1, found: true });
  expect(new Uint32Array(engine.render(-1).data.buffer)).toEqual(src);
});

test("同轮先展示色差更小的候选，误判继续展示另一方向", () => {
  const { engine } = fixture(123, 87);
  const steps = search({ ...engine, score: (r) => (r === 1 ? 5 : r === -1 ? 10 : 30) }, false);
  expect(steps.next().value).toMatchObject({ checked: 2, position: 1, found: true, more: true });
  expect(steps.next().value).toMatchObject({ checked: 2, position: -1, found: true, more: false });
  expect(steps.next().value).toMatchObject({ checked: 4, position: -2, found: false });
});

function autoFixture(score: (position: number) => number) {
  const { engine, prepare, src } = fixture(123, 87);
  const input = prepare(src);
  const imageData = shallowRef(input);
  const frames: ImageData[] = [];
  const errors: string[] = [];
  const scope = effectScope();
  const state = scope.run(() =>
    useAutoSearch({
      imageData,
      prepare: async (image) => {
        engine.prepare(image);
        return { ...engine, score };
      },
      renderCanvas: (frame) => frames.push(frame),
      nextPaint: async () => {},
      lastDuration: ref(null),
      onError: (error) => errors.push(error),
    }),
  );
  if (!state) throw new Error("无法创建搜寻状态");
  return { input, imageData, frames, state, scope, errors };
}

test("自动寻找无命中时，后续裁剪搜寻和画布都使用搜索前的输入", async () => {
  const { state, input, imageData, frames, scope, errors } = autoFixture(() => 1);
  await state.autoFind();
  expect(errors).toEqual([]);
  expect(state.checkedCount.value).toBe(100);
  expect(state.autoRunning.value).toBe(false);
  expect(frames[0].data).not.toEqual(input.data);
  expect(frames.at(-1)).toBe(input);
  expect(imageData.value).toBe(input);
  expect(state.autoScore.value).toBeNull();
  scope.stop();
});

test("自动寻找在画布显示中间帧后停止，不会留下错误尺寸置换的像素", async () => {
  const { state, input, imageData, frames, scope } = autoFixture(() => 1);
  const stop = watch(state.checkedCount, () => state.cancelAutoSearch(), { once: true });
  await state.autoFind();
  stop();
  expect(state.checkedCount.value).toBe(2);
  expect(frames[0]).not.toBe(input);
  expect(frames.at(-1)).toBe(input);
  expect(imageData.value).toBe(input);
  scope.stop();
});

test("第 50 轮误判继续使用预览开启新预算，取消仍恢复首次输入", async () => {
  const { state, input, imageData, frames, scope } = autoFixture((r) => (r === -50 ? 1 : 10));
  await state.autoFind();
  expect(state.autoPaused.value).toBe(true);
  expect(state.checkedCount.value).toBe(100);
  const first = frames.at(-1);
  await state.continueAutoSearch();
  expect(state.autoPaused.value).toBe(true);
  expect(state.checkedCount.value).toBe(100);
  expect(frames.at(-1)?.data).not.toEqual(first?.data);
  state.cancelAutoSearch();
  expect(imageData.value).toBe(input);
  expect(frames.at(-1)).toBe(input);
  scope.stop();
});

test("中途停止、误判取消及继续异常均不替换输入，只有确认才写入候选", async () => {
  const { state, input, imageData, frames, scope, errors } = autoFixture((position) => {
    if (position === -2) throw new Error("测试中断");
    return position === -1 ? 1 : 10;
  });
  const running = state.autoFind();
  state.cancelAutoSearch();
  await running;
  expect(frames.at(-1)).toBe(input);
  await state.autoFind();
  expect(state.autoPaused.value).toBe(true);
  expect(frames.at(-1)).not.toBe(input);
  expect(imageData.value).toBe(input);
  state.cancelAutoSearch();
  expect(frames.at(-1)).toBe(input);
  expect(state.autoRunning.value).toBe(false);
  await state.autoFind();
  await state.continueAutoSearch();
  expect(errors).toEqual(["测试中断"]);
  expect(imageData.value).toBe(input);
  expect(frames.at(-1)).toBe(input);
  await state.autoFind();
  state.endAutoSearch();
  expect(imageData.value).toBe(frames.at(-1));
  expect(imageData.value).not.toBe(input);
  expect(state.autoRunning.value).toBe(false);
  scope.stop();
});
