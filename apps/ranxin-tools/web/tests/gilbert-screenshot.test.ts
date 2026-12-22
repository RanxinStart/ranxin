import { expect, test } from "bun:test";
import {
  buildPermutation,
  permutePixels,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";
import {
  type Candidate,
  cropFrame,
  detectBorder,
  type Frame,
  inferSizes,
  inverseResize,
  markLikely,
  recoverScreenshot,
  renderRecovery,
  repairMissing,
  spectrumPeaks,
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
(globalThis as { ImageData?: unknown }).ImageData = TestImageData;
function fixture(width: number, height: number): Frame {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      data[p] = 35 + Math.round((90 * x) / width) + (y < height * 0.38 ? 20 : 100);
      data[p + 1] = 50 + Math.round((140 * y) / height) + (x < width * 0.7 ? 42 : 0);
      data[p + 2] = 60 + Math.floor(x / 13) * 3 + Math.floor(y / 15) * 3;
      data[p + 3] = 255;
    }
  return { width, height, data };
}
function mixed(frame: Frame): Frame {
  const data = permutePixels(
    new Uint32Array(frame.data.buffer),
    buildPermutation(frame.width, frame.height),
    false,
  );
  return {
    width: frame.width,
    height: frame.height,
    data: new Uint8ClampedArray(data.buffer as ArrayBuffer),
  };
}
function options(frame: Frame, mode: "spectrum" | "crop" = "spectrum") {
  return { mode, region: { x: 0, y: 0, width: frame.width, height: frame.height }, rounds: 1 };
}
/** 不复用坐标或缓冲，作为原有双线性运算和钳位顺序的像素参照。 */
function referenceResize(frame: Frame, width: number, height: number): Frame {
  const data = new Uint8ClampedArray(width * height * 4);
  const coord = (pos: number, from: number, to: number) =>
    Math.max(0, Math.min(from - 1, ((pos + 0.5) * from) / to - 0.5));
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const rx = coord(x, frame.width, width),
        ry = coord(y, frame.height, height);
      const x1 = Math.floor(rx),
        x2 = Math.min(x1 + 1, frame.width - 1),
        y1 = Math.floor(ry),
        y2 = Math.min(y1 + 1, frame.height - 1);
      const u = rx - x1,
        v = ry - y1;
      const pixel = (sy: number, sx: number, c: number) =>
        frame.data[(sy * frame.width + sx) * 4 + c];
      for (let c = 0; c < 4; c++)
        data[(y * width + x) * 4 + c] =
          (pixel(y1, x1, c) * (1 - u) + pixel(y1, x2, c) * u) * (1 - v) +
          (pixel(y2, x1, c) * (1 - u) + pixel(y2, x2, c) * u) * v;
    }
  return { width, height, data };
}
test("复用行与像素缓冲后，逆采样和旧版参考逐字节一致", () => {
  const input = fixture(17, 11);
  input.data.forEach((_, i) => {
    input.data[i] = (i * 97 + (i % 11) * 31) % 256;
  });
  const original = input.data.slice();
  for (const [width, height] of [
    [2, 3],
    [8, 20],
    [31, 5],
    [34, 22],
  ]) {
    const estimate = referenceResize(input, width, height);
    expect(inverseResize(input, { width, height }, 0).data).toEqual(estimate.data);
    for (let step = 0; step < 5; step++) {
      const remainder = referenceResize(estimate, input.width, input.height);
      for (let i = 0; i < remainder.data.length; i++)
        remainder.data[i] = 128 + (input.data[i] - remainder.data[i]) * 0.5;
      const correction = referenceResize(remainder, width, height);
      for (let i = 0; i < estimate.data.length; i++)
        estimate.data[i] += (correction.data[i] - 128) * 2;
      expect(inverseResize(input, { width, height }, step + 1).data).toEqual(estimate.data);
    }
  }
  expect(input.data).toEqual(original);
});
test("缩放和缺边搜寻报告有明细且数值不回退", async () => {
  const encoded = mixed(fixture(157, 119));
  for (const mode of ["spectrum", "crop"] as const) {
    const values: number[] = [];
    const details: string[] = [];
    const stages = new Set<string>();
    await recoverScreenshot(
      encoded,
      { ...options(encoded, mode), maxPadding: 2 },
      factory,
      (stage, value, detail) => {
        stages.add(stage);
        values.push(value);
        if (detail) details.push(detail);
      },
    );
    expect(values.every((value, i) => i === 0 || value + 1e-9 >= values[i - 1])).toBe(true);
    expect(values[values.length - 1]).toBe(100);
    expect(details.some((detail) => detail.includes("已检查") && detail.includes("×"))).toBe(true);
    if (mode === "spectrum") {
      expect(details.some((detail) => detail.includes("逆采样 1/3"))).toBe(true);
      expect(details.some((detail) => detail.includes("轮次 2/2"))).toBe(true);
      expect(stages.has("分析采样频谱")).toBe(true);
      expect(stages.has("精评直接恢复")).toBe(true);
    } else {
      expect(stages.has("精评缺边候选")).toBe(true);
    }
  }
});
test("FFT 在已知基频及谐波中返回可重复的峰值", () => {
  const n = 1280,
    profile = Float64Array.from(
      { length: n },
      (_, i) =>
        0.6 +
        0.14 * Math.sin((2 * Math.PI * 54 * i) / n) +
        0.08 * Math.cos((2 * Math.PI * 613 * i) / n),
    );
  const peaks = spectrumPeaks(profile);
  expect(peaks[0].cycles).toBeCloseTo(54, 0);
  expect(peaks.some((p) => Math.abs(p.cycles - 613) < 0.5)).toBe(true);
  expect(spectrumPeaks(new Float64Array(n))).toEqual([]);
});
test("置信度同时要求色差下降、绝对差值、覆盖率和候选领先", () => {
  const make = (
    ratio: number,
    round: number,
    coverage = 1,
    baseline = 50,
    pairs = 6000,
  ): Candidate => ({
    plan: { sizes: [{ width: 100, height: 90 }], round },
    ratio,
    baseline,
    score: baseline * ratio,
    coverage,
    pairs,
    likely: false,
  });
  expect(markLikely([make(0.7, -1), make(0.9, 1)])[0].likely).toBe(true);
  expect(markLikely([make(0.79, -1), make(1.0, 1)])[0].likely).toBe(false);
  expect(markLikely([make(0.7, -1), make(0.74, 1)])[0].likely).toBe(false);
  expect(markLikely([make(0.7, -1, 0.7)])[0].likely).toBe(false);
  expect(markLikely([make(0.5, -1, 1, 2)])[0].likely).toBe(false);
  expect(markLikely([make(0.5, -1, 1, 50, 100)])[0].likely).toBe(false);
});
test("原图尺寸未改变的混淆可正确逆转，不修改原始输入", async () => {
  const original = fixture(123, 87),
    encoded = mixed(original),
    before = encoded.data.slice();
  const results = await recoverScreenshot(
    encoded,
    { ...options(encoded, "crop"), maxPadding: 0 },
    factory,
  );
  expect(results[0].plan.round).toBe(-1);
  expect(results[0].likely).toBe(true);
  const rendered = await renderRecovery(encoded, options(encoded).region, results[0].plan, factory);
  expect(rendered.data).toEqual(original.data);
  expect(encoded.data).toEqual(before);
});
test("裁切后通过掩码排除缺失像素，正确分配四边并保留全部已知像素", async () => {
  const original = fixture(160, 120),
    encoded = mixed(original);
  const partial = cropFrame(encoded, { x: 2, y: 1, width: 157, height: 118 });
  const opts = { ...options(partial, "crop"), target: { width: 160, height: 120 } };
  const results = await recoverScreenshot(partial, opts, factory);
  const best = results[0];
  expect(best.plan.padding).toEqual({ left: 2, top: 1, right: 1, bottom: 1 });
  expect(best.plan.round).toBe(-1);
  expect(best.coverage).toBeCloseTo((157 * 118) / (160 * 120), 5);
  const result = await renderRecovery(partial, opts.region, best.plan, factory);
  let known = 0;
  for (let i = 0; i < result.data.length; i += 4) {
    if (result.data[i + 3] === 0) continue;
    known++;
    expect(result.data.slice(i, i + 4)).toEqual(original.data.slice(i, i + 4));
  }
  expect(known).toBe(157 * 118);
});
test("可靠的纯色外框可检测，纯色图片不擅自裁切", () => {
  const src = fixture(80, 60),
    outer = { width: 90, height: 70, data: new Uint8ClampedArray(90 * 70 * 4) };
  for (let i = 0; i < outer.data.length; i += 4) outer.data[i + 3] = 255;
  for (let y = 0; y < src.height; y++)
    outer.data.set(
      src.data.subarray(y * src.width * 4, (y + 1) * src.width * 4),
      ((y + 5) * outer.width + 5) * 4,
    );
  expect(detectBorder(outer)).toEqual({ x: 5, y: 5, width: 80, height: 60 });
  outer.data.fill(128);
  expect(detectBorder(outer)).toEqual({ x: 0, y: 0, width: 90, height: 70 });
});
test("指定尺寸支持非整数缩放，正确逆转方向不强行标记成功", async () => {
  const original = fixture(184, 138),
    encoded = mixed(original),
    scaled = inverseResize(encoded, { width: 175, height: 131 }, 0);
  const opts = { ...options(scaled), target: { width: 184, height: 138 } };
  const result = await recoverScreenshot(scaled, opts, factory);
  expect(result[0].plan.round).toBe(-1);
  expect(result[0].plan.sizes[result[0].plan.sizes.length - 1]).toEqual({
    width: 184,
    height: 138,
  });
  expect(result[0].ratio).toBeLessThan(0.85);
});
test("随机噪声或纯色不能确认成功，非法有效区拒绝", async () => {
  const pure = fixture(60, 48);
  pure.data.fill(128);
  expect(inferSizes(pure)).toEqual([{ width: 60, height: 48 }]);
  const result = await recoverScreenshot(pure, options(pure, "crop"), factory);
  expect(result.every((c) => !c.likely)).toBe(true);
  let seed = 2345;
  for (let i = 0; i < pure.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pure.data[i] = seed >>> 24;
  }
  const noise = await recoverScreenshot(pure, { ...options(pure, "crop"), maxPadding: 2 }, factory);
  expect(noise.every((c) => !c.likely)).toBe(true);
  expect(() => cropFrame(pure, { x: 0, y: 0, width: 61, height: 48 })).toThrow();
});

test("插值仅修改缺失掩码，不覆盖已知颜色或原有透明像素", () => {
  const frame = fixture(4, 4);
  frame.data[3] = 0;
  const validity = new Uint8ClampedArray(frame.data.length);
  for (let i = 3; i < validity.length; i += 4) validity[i] = 255;
  const missing = 5 * 4;
  frame.data.fill(0, missing, missing + 4);
  validity[missing + 3] = 0;
  const repaired = repairMissing(frame, validity);
  expect(repaired.data[missing + 3]).toBe(255);
  expect(repaired.data[3]).toBe(0);
  for (let i = 0; i < frame.data.length; i += 4)
    if (i !== missing) expect(repaired.data.slice(i, i + 4)).toEqual(frame.data.slice(i, i + 4));
  expect(frame.data[missing + 3]).toBe(0);
});

test("未知宽高的两次缩放无需手动提示即可从频谱命中原始尺寸", async () => {
  const W = 400,
    H = 300;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const v = 100 + 50 * Math.sin(x / 15) + 35 * Math.cos(y / 11) + 20 * Math.sin(x / 3 + y / 7);
      data[p] = v + (x < W / 2 ? 40 : 0);
      data[p + 1] = v * 0.7 + (y < H / 2 ? 40 : 0);
      data[p + 2] = v * 0.9 + 20;
      data[p + 3] = 255;
    }
  const obfuscated = mixed({ width: W, height: H, data });
  const twice = inverseResize(
    inverseResize(obfuscated, { width: 383, height: 288 }, 0),
    { width: 456, height: 343 },
    0,
  );
  const result = await recoverScreenshot(twice, options(twice), factory);
  const best = result[0];
  expect(best.plan.sizes[best.plan.sizes.length - 1]).toEqual({ width: W, height: H });
  expect(best.plan.round).toBe(-1);
  expect(best.likely).toBe(true);
});
