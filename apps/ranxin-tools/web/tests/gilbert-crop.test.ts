import { afterAll, expect, test } from "bun:test";
import { buildPermutation } from "../src/tools/GilbertObfuscator/composables/useGilbert";
import {
  recoverScreenshot,
  renderRecovery,
} from "../src/tools/GilbertObfuscator/screenshotRecovery";

const module = await WebAssembly.compile(
  await Bun.file(
    new URL("../src/tools/GilbertObfuscator/gilbert.wasm", import.meta.url),
  ).arrayBuffer(),
);
const factory = async () => new WebAssembly.Instance(module);
class TestImageData {
  constructor(
    readonly data: Uint8ClampedArray<ArrayBuffer>,
    readonly width: number,
    readonly height: number,
  ) {}
}
const scope = globalThis as { ImageData?: unknown };
const originalImageData = scope.ImageData;
scope.ImageData ??= TestImageData;
afterAll(() => {
  if (originalImageData === undefined) delete scope.ImageData;
});

for (const [w, h, left, top, right, bottom] of [
  [163, 122, 7, 3, 4, 6],
  [144, 197, 13, 5, 2, 11],
  [271, 183, 3, 1, 0, 0],
]) {
  test(`默认参数无尺寸提示还原 ${w}×${h} 非对称裁剪`, async () => {
    const width = w - left - right,
      height = h - top - bottom;
    const data = new Uint8ClampedArray(width * height * 4);
    const expected = new Uint8ClampedArray(w * h * 4).fill(255);
    const order = buildPermutation(w, h);
    const shift = Math.round(0.6180339887498949 * order.length);
    // 直接按 JS 曲线参考将可见像素写入裁剪图，同时记录原图中每个缺失位置。
    for (let i = 0; i < order.length; i++) {
      const from = order[i],
        to = order[(i + shift) % order.length];
      const u = (to % w) - left,
        v = Math.floor(to / w) - top;
      if (u < 0 || u >= width || v < 0 || v >= height) continue;
      const x = from % w,
        y = Math.floor(from / w);
      const color = [x % 256, y, (x + y < w / 2 ? 31 : 216) + Math.floor(x / 256), 255];
      expected.set(color, from * 4);
      data.set(color, (v * width + u) * 4);
    }
    const frame = { width, height, data };
    const region = { x: 0, y: 0, width, height };
    const candidates = await recoverScreenshot(
      frame,
      { region, scale: true, crop: true, rounds: 1, margin: 6, maxPadding: 16 },
      factory,
    );
    expect(candidates.length).toBeGreaterThan(0);
    const { plan } = candidates[0];
    expect(plan.sizes.at(-1)).toEqual({ width: w, height: h });
    expect(plan.round).toBe(-1);
    expect(plan.padding).toEqual({ left, top, right, bottom });
    const restored = await renderRecovery(frame, region, plan, factory);
    expect(restored.data.length).toBe(expected.length);
    expect(restored.data.findIndex((v, i) => v !== expected[i])).toBe(-1);
  });
}
