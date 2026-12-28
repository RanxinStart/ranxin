import { expect, test } from "bun:test";
import {
  buildPermutation,
  permutePixels,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";
import {
  type Candidate,
  candidateRankingScore,
  comparisonAxis,
  comparisonTrials,
  cropFrame,
  detectBorder,
  type Frame,
  inferSizes,
  inverseResize,
  makeThumbnail,
  markLikely,
  type Plan,
  type RecoveryOptions,
  type Region,
  ratioRadius,
  ratioSteps,
  recoverScreenshot,
  refineCandidate,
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
function fullRegion(frame: Frame): Region {
  return { x: 0, y: 0, width: frame.width, height: frame.height };
}
function options(frame: Frame, extra: Partial<RecoveryOptions> = {}): RecoveryOptions {
  return { region: fullRegion(frame), scale: true, crop: true, rounds: 1, ...extra };
}
function assertKnownExactMissingWhite(result: Frame, original: Frame, knownCount: number) {
  expect(result.width).toBe(original.width);
  expect(result.height).toBe(original.height);
  let exact = 0,
    white = 0;
  for (let i = 0; i < result.data.length; i += 4) {
    expect(result.data[i + 3]).toBe(255);
    if (
      result.data[i] === original.data[i] &&
      result.data[i + 1] === original.data[i + 1] &&
      result.data[i + 2] === original.data[i + 2]
    )
      exact++;
    else if (result.data[i] === 255 && result.data[i + 1] === 255 && result.data[i + 2] === 255)
      white++;
    else throw new Error(`非已知像素也不是白色补点：${i / 4} -> ${result.data.slice(i, i + 4)}`);
  }
  expect(exact).toBe(knownCount);
  expect(white).toBe(original.width * original.height - knownCount);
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
  for (const extra of [
    { scale: true, crop: false },
    { scale: false, crop: true },
    { scale: true, crop: true },
  ] as const) {
    const values: number[] = [];
    const details: string[] = [];
    await recoverScreenshot(
      encoded,
      { ...options(encoded, extra), maxPadding: 2 },
      factory,
      (_stage, value, detail) => {
        values.push(value);
        if (detail) details.push(detail);
      },
    );
    expect(values.every((value, i) => i === 0 || value + 1e-9 >= values[i - 1])).toBe(true);
    expect(values[values.length - 1]).toBe(100);
    expect(details.some((detail) => detail.includes("已检查") && detail.includes("×"))).toBe(true);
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
  // 几何重复时不能用低覆盖率的原始色差淘汰综合评分更优的项。
  const deduped = markLikely([make(0.4, -1, 0.4), make(0.45, -1, 1)]);
  expect(deduped).toHaveLength(1);
  expect(deduped[0].coverage).toBe(1);
  expect(candidateRankingScore(deduped[0])).toBe(0.45);
});
test("原图尺寸未改变的混淆可正确逆转，不修改原始输入", async () => {
  const original = fixture(123, 87),
    encoded = mixed(original),
    before = encoded.data.slice();
  const results = await recoverScreenshot(encoded, options(encoded, { maxPadding: 12 }), factory);
  expect(results[0].plan.round).toBe(-1);
  expect(results[0].likely).toBe(true);
  const rendered = await renderRecovery(encoded, fullRegion(encoded), results[0].plan, factory);
  expect(rendered.data).toEqual(original.data);
  expect(encoded.data).toEqual(before);
});
test("裁切后缺失像素默认补白、已知像素逐字节保留且位置分配正确", async () => {
  const original = fixture(160, 120),
    encoded = mixed(original);
  const partial = cropFrame(encoded, { x: 2, y: 1, width: 157, height: 118 });
  const opts = options(partial, { target: { width: 160, height: 120 } });
  const results = await recoverScreenshot(partial, opts, factory);
  const best = results[0];
  expect(best.plan.padding).toEqual({ left: 2, top: 1, right: 1, bottom: 1 });
  expect(best.plan.round).toBe(-1);
  expect(best.coverage).toBeCloseTo((157 * 118) / (160 * 120), 3);
  const result = await renderRecovery(partial, opts.region, best.plan, factory);
  assertKnownExactMissingWhite(result, original, 157 * 118);
  // 可选邻域插值修补时，已知像素仍不改动，且结果无透明像素
  const repaired = await renderRecovery(partial, opts.region, best.plan, factory, true);
  expect(Array.from(repaired.data.filter((_, i) => i % 4 === 3))).toEqual(
    new Array(original.width * original.height).fill(255),
  );
});
test("纯裁切关闭缩放开关后，手动四边缺失支持大缺边精确补白", async () => {
  const original = fixture(200, 160),
    encoded = mixed(original);
  const partial = cropFrame(encoded, { x: 26, y: 18, width: 152, height: 128 });
  const padding = { left: 26, top: 18, right: 22, bottom: 14 };
  const opts = options(partial, { scale: false, crop: true, padding });
  const results = await recoverScreenshot(partial, opts, factory);
  const best = results[0];
  expect(best.plan.sizes[best.plan.sizes.length - 1]).toEqual({ width: 200, height: 160 });
  expect(best.plan.padding).toEqual(padding);
  expect(best.plan.round).toBe(-1);
  expect(best.likely).toBe(true);
  const result = await renderRecovery(partial, opts.region, best.plan, factory);
  assertKnownExactMissingWhite(result, original, 152 * 128);
});
test("缩放默认开启，固定大缺边仍优先按原比例还原", async () => {
  const original = fixture(200, 160);
  const cut = cropFrame(mixed(original), { x: 26, y: 18, width: 152, height: 128 });
  const padding = { left: 26, top: 18, right: 22, bottom: 14 };
  const [best] = await recoverScreenshot(cut, options(cut, { padding }), factory);
  expect(best.plan.geom).toEqual({ scaleX: 1, scaleY: 1, offsetX: -26, offsetY: -18 });
  expect(best.plan.padding).toEqual(padding);
  const result = await renderRecovery(cut, fullRegion(cut), best.plan, factory);
  assertKnownExactMissingWhite(result, original, 152 * 128);
});

test("第三轮混淆在非零框选坐标下精确还原，保留奇数缺边", async () => {
  const original = fixture(167, 121);
  const input = mixed(mixed(mixed(original)));
  const region = { x: 4, y: 1, width: 162, height: 118 };
  const [best] = await recoverScreenshot(
    input,
    { region, scale: false, crop: true, rounds: 3, maxPadding: 5 },
    factory,
  );
  expect(best.plan.round).toBe(-3);
  expect(best.plan.padding).toEqual({ left: 4, top: 1, right: 1, bottom: 2 });
  const result = await renderRecovery(input, region, best.plan, factory);
  assertKnownExactMissingWhite(result, original, 162 * 118);
});

test("精修左上各缺 1 px 的候选，坐标 -1 不会误用初始缓存", async () => {
  const original = fixture(121, 87);
  const cut = cropFrame(mixed(original), { x: 1, y: 1, width: 118, height: 86 });
  const [best] = await refineCandidate(
    cut,
    fullRegion(cut),
    {
      sizes: [{ width: 121, height: 87 }],
      round: -1,
      geom: { scaleX: 1, scaleY: 1, offsetX: -1, offsetY: -1 },
    },
    { span: 0 },
  );
  expect(best.plan.padding).toEqual({ left: 1, top: 1, right: 2, bottom: 0 });
  expect(best.coverage).toBeCloseTo((118 * 86) / (121 * 87), 6);
  expect(best.ratio).toBeLessThan(0.5);
  const result = await renderRecovery(cut, fullRegion(cut), best.plan, factory);
  assertKnownExactMissingWhite(result, original, 118 * 86);
});

test("框选多带不对称纯色背景时，容差内恢复精确原比例", async () => {
  const original = fixture(153, 112);
  const encoded = mixed(original);
  const frame = { width: 158, height: 117, data: new Uint8ClampedArray(158 * 117 * 4).fill(255) };
  for (let y = 0; y < original.height; y++) {
    frame.data.set(encoded.data.subarray(y * 153 * 4, (y + 1) * 153 * 4), ((y + 1) * 158 + 3) * 4);
  }
  const [best] = await recoverScreenshot(
    frame,
    options(frame, { scale: false, margin: 4, maxPadding: 2 }),
    factory,
  );
  expect(best.plan.geom).toEqual({ scaleX: 1, scaleY: 1, offsetX: 3, offsetY: 1 });
  const result = await renderRecovery(frame, fullRegion(frame), best.plan, factory);
  expect(result.data).toEqual(original.data);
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
  const opts = options(scaled, { scale: true, crop: false, target: { width: 184, height: 138 } });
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
  const result = await recoverScreenshot(pure, options(pure, { maxPadding: 0 }), factory);
  expect(result.every((c) => !c.likely)).toBe(true);
  let seed = 2345;
  for (let i = 0; i < pure.data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pure.data[i] = seed >>> 24;
  }
  const noise = await recoverScreenshot(pure, { ...options(pure), maxPadding: 2 }, factory);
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
  const result = await recoverScreenshot(
    twice,
    options(twice, { scale: true, crop: false }),
    factory,
  );
  const best = result[0];
  expect(best.plan.sizes[best.plan.sizes.length - 1]).toEqual({ width: W, height: H });
  expect(best.plan.round).toBe(-1);
  expect(best.likely).toBe(true);
});

for (const [scale, round] of [
  [1.4, -1],
  [2, 1],
  [2.37, -1],
]) {
  test(`放大 ${scale} 倍后非对称截取，未指定原始尺寸能找到第 ${round} 轮`, async () => {
    const w = 347,
      h = 251;
    const original = fixture(w, h);
    const data = permutePixels(
      new Uint32Array(original.data.buffer),
      buildPermutation(w, h),
      round > 0,
    );
    const sw = Math.round(w * scale),
      sh = Math.round(h * scale);
    const scaled = inverseResize(
      { width: w, height: h, data: new Uint8ClampedArray(data.buffer) },
      { width: sw, height: sh },
      0,
    );
    const cut = cropFrame(scaled, { x: 5, y: 6, width: sw - 8, height: sh - 11 });
    const [best] = await recoverScreenshot(cut, options(cut, { maxPadding: 10 }), factory);
    expect(best.plan.sizes.at(-1)).toEqual({ width: w, height: h });
    expect(best.plan.round).toBe(round);
    expect(best.plan.geom).toEqual({ scaleX: sw / w, scaleY: sh / h, offsetX: -5, offsetY: -6 });
    const out = await renderRecovery(cut, fullRegion(cut), best.plan, factory);
    let sum = 0,
      count = 0;
    for (let i = 0; i < out.data.length; i += 4) {
      if (out.data[i] === 255 && out.data[i + 1] === 255 && out.data[i + 2] === 255) continue;
      for (let c = 0; c < 3; c++) sum += Math.abs(out.data[i + c] - original.data[i + c]);
      count++;
    }
    expect(count).toBeGreaterThan(w * h * 0.9);
    expect(sum / (count * 3)).toBeLessThan(3);
  }, 15000);
}

test("置换回到原位的周期取决于总像素数和取整步长，不能按二次幂轮次判断", async () => {
  // 640 × 384 = 245760，步长 151888，最大公约数 16，阶为 15360。
  const original = fixture(640, 384);
  const encoded = mixed(original);
  const restore = (net: number) =>
    renderRecovery(
      encoded,
      fullRegion(encoded),
      {
        sizes: [{ width: 640, height: 384 }],
        round: net - 1,
        geom: { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 },
      },
      factory,
    );
  for (const n of [2, 4, 8, 16, 32, 15360 / 2, 15360 / 3, 15360 / 5]) {
    const frame = await restore(n);
    expect(frame.data.some((v, i) => v !== original.data[i])).toBe(true);
  }
  expect((await restore(15360)).data).toEqual(original.data);
});

test("同一张截图按 1/4 宽高还原仍有轮廓，精修跨层级找回原像素", async () => {
  const original = fixture(256, 256);
  const encoded = mixed(original);
  const coarse: Plan = {
    sizes: [{ width: 64, height: 64 }],
    round: -1,
    geom: { scaleX: 4, scaleY: 4, offsetX: 0, offsetY: 0 },
  };
  const box = fullRegion(encoded);
  const fixed = await refineCandidate(encoded, box, coarse, { span: 0 });
  expect(fixed[0].plan.sizes[0]).toEqual(coarse.sizes[0]);
  const results = await refineCandidate(encoded, box, coarse, { span: 2 });
  expect(results.every((c) => c.plan.round === -1)).toBe(true);
  expect(results[0].plan.sizes[0]).toEqual({ width: 256, height: 256 });
  const restored = await renderRecovery(encoded, box, results[0].plan, factory);
  expect(restored.data).toEqual(original.data);
});

test("等比递增按小数步长比较，固定位置与轮次，每档最佳不跳档", async () => {
  for (const factor of [3.8, 5.1]) {
    const original = fixture(Math.round(100 * factor), Math.round(80 * factor));
    const input = mixed(original);
    const results = await refineCandidate(
      input,
      fullRegion(input),
      {
        sizes: [{ width: 100, height: 80 }],
        round: -1,
      },
      { mode: "ratio", adjustEdges: false, range: { start: 3.7, end: 5.2, step: 0.1 } },
    );
    expect(results).toHaveLength(16);
    const levels = results
      .filter((c) => c.levelBest)
      .sort((a, b) => (a.dimensionFactor ?? 0) - (b.dimensionFactor ?? 0));
    expect(levels).toHaveLength(16);
    for (const [i, c] of levels.entries()) {
      expect(c.dimensionFactor).toBe((37 + i) / 10);
      expect(c.plan.sizes[0]).toEqual({ width: 370 + i * 10, height: 296 + i * 8 });
      expect(c.plan.round).toBe(-1);
    }
    const chosen = results.find((c) => c.preferred);
    expect(chosen?.dimensionFactor).toBe(factor);
    if (!chosen) throw new Error("没有推荐项");
    const restored = await renderRecovery(input, fullRegion(input), chosen.plan, factory);
    expect(restored.data).toEqual(original.data);
  }
});

test("等比递增支持单点、百分位、边界校验和亚像素截图位置", async () => {
  const base = { width: 101, height: 77 };
  expect(ratioSteps(base).steps).toHaveLength(56);
  expect(ratioSteps(base, { start: 1, end: 6, step: 0.01 }).steps).toHaveLength(501);
  expect(
    ratioSteps(base, { start: 3.79, end: 3.81, step: 0.01 }).steps.map((s) => s.factor),
  ).toEqual([3.79, 3.8, 3.81]);
  for (const range of [
    { start: 3, end: 2, step: 0.1 },
    { start: 1, end: 2, step: 0 },
    { start: 0, end: 6, step: 0.01 },
  ]) {
    expect(ratioSteps(base, range).error).toBeTruthy();
  }
  expect(ratioSteps({ width: 2000, height: 1000 }).steps.at(-1)?.factor).toBe(2.2);
  const input = mixed(fixture(384, 293));
  const [c] = await refineCandidate(
    input,
    fullRegion(input),
    {
      sizes: [base],
      round: 1,
      geom: { scaleX: 3.8, scaleY: 3.8, offsetX: -0.5, offsetY: 1.25 },
    },
    { mode: "ratio", adjustEdges: false, range: { start: 3.8, end: 3.8, step: 0.01 } },
  );
  expect(c.plan.sizes[0]).toEqual({ width: 384, height: 293 });
  expect(c.plan.geom).toEqual({
    scaleX: (3.8 * 101) / 384,
    scaleY: (3.8 * 77) / 293,
    offsetX: -0.5,
    offsetY: 1.25,
  });
  expect(c.plan.round).toBe(1);
});

test("以 1 倍为基准，缩小时保持等比，放大时四边各自移动到倍率对应的边界", async () => {
  expect([0.5, 1, 1.1, 2, 3.8, 5.1].map(ratioRadius)).toEqual([0, 0, 2, 2, 4, 6]);
  const base = { width: 100, height: 80 };
  const input = mixed(fixture(200, 160));
  const smaller = await refineCandidate(
    input,
    fullRegion(input),
    {
      sizes: [base],
      round: -1,
      geom: { scaleX: 2, scaleY: 2, offsetX: -1, offsetY: 0.5 },
    },
    { mode: "ratio", range: { start: 0.5, end: 1, step: 0.25 } },
  );
  expect(smaller.map((c) => c.plan.sizes[0]).sort((a, b) => a.width - b.width)).toEqual([
    { width: 50, height: 40 },
    { width: 75, height: 60 },
    base,
  ]);
  expect(smaller.every((c) => c.plan.geom?.offsetX === -1 && c.plan.geom.offsetY === 0.5)).toBe(
    true,
  );
  for (const radius of [2, 4]) {
    const factor = radius === 2 ? 2 : 3.8;
    const width = 100 * factor,
      height = 80 * factor;
    const cut = cropFrame(mixed(fixture(width + radius * 2, height + radius)), {
      x: radius,
      y: radius,
      width,
      height,
    });
    const [c] = await refineCandidate(
      cut,
      fullRegion(cut),
      { sizes: [base], round: -1 },
      { mode: "ratio", range: { start: factor, end: factor, step: 0.01 } },
    );
    expect(c.plan.sizes[0]).toEqual({ width: width + radius * 2, height: height + radius });
    expect(c.plan.geom).toEqual({ scaleX: 1, scaleY: 1, offsetX: -radius, offsetY: -radius });
  }
});

test("全局前 20 不按倍率分配名额，去除重复几何并保留每档第一名", async () => {
  const input = mixed(fixture(200, 160));
  const run = (start: number, end: number) =>
    refineCandidate(
      input,
      fullRegion(input),
      { sizes: [{ width: 100, height: 80 }], round: -1 },
      { mode: "ratio", range: { start, end, step: 0.1 } },
    );
  const only = await run(2, 2);
  expect(only).toHaveLength(20);
  expect(only.filter((c) => c.levelBest)).toHaveLength(1);
  const both = await run(2, 2.1);
  const top = both.filter((c) => c.globalRank);
  expect(top.map((c) => c.globalRank)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  expect(new Set(top.map((c) => JSON.stringify(c.plan))).size).toBe(20);
  expect(both.filter((c) => c.levelBest)).toHaveLength(2);
  expect(top[0].preferred).toBe(true);
  const scores = top.map(candidateRankingScore);
  expect(scores.every(Number.isFinite)).toBe(true);
  expect(scores).toEqual([...scores].sort((a, b) => a - b));
  const omitted = both.filter((c) => c.globalRank === undefined && c.rankingScore !== undefined);
  expect(omitted.every((c) => candidateRankingScore(c) >= scores[scores.length - 1])).toBe(true);
  expect(top[0].plan).toEqual(only[0].plan);
  expect(top.filter((c) => c.dimensionFactor === 2).length).toBeGreaterThan(1);
});

test("倍率优先支持零边距、非二次幂尺寸和缩小的截图，仅调四边固定倍率", async () => {
  const original = fixture(288, 216);
  const mixedFrame = mixed(original);
  const size = { width: 288, height: 216 };
  const scaled = inverseResize(mixedFrame, { width: 432, height: 324 }, 0);
  const cut = cropFrame(scaled, { x: 3, y: 2, width: 425, height: 317 });
  const base: Plan = {
    sizes: [{ width: 96, height: 72 }],
    round: -1,
    geom: { scaleX: 4.5, scaleY: 4.5, offsetX: -3, offsetY: -2 },
  };
  const fixed = await refineCandidate(cut, fullRegion(cut), base, { mode: "edges", span: 2 });
  expect(fixed.every((c) => c.plan.geom?.scaleX === 4.5 && c.plan.geom.scaleY === 4.5)).toBe(true);
  const [best] = await refineCandidate(cut, fullRegion(cut), base, { mode: "scale", span: 0 });
  expect(best.plan.sizes[0]).toEqual(size);
  expect(best.plan.geom).toEqual({ scaleX: 1.5, scaleY: 1.5, offsetX: -3, offsetY: -2 });
  const reduced = inverseResize(mixedFrame, { width: 216, height: 162 }, 0);
  const [larger] = await refineCandidate(reduced, fullRegion(reduced), {
    sizes: [{ width: 216, height: 162 }],
    round: -1,
  });
  expect(larger.plan.sizes[0]).toEqual(size);
  expect(larger.plan.geom?.scaleX).toBe(0.75);
});

test("放大后裁切的截图优先选能解释细节的层级，保留正确尺寸", async () => {
  const original = fixture(256, 256);
  const scaled = inverseResize(mixed(original), { width: 384, height: 384 }, 0);
  const cut = cropFrame(scaled, { x: 4, y: 3, width: 376, height: 378 });
  for (const factor of [1, 2, 4]) {
    const [best] = await refineCandidate(
      cut,
      fullRegion(cut),
      {
        sizes: [{ width: 256 / factor, height: 256 / factor }],
        round: -1,
        geom: { scaleX: 1.5 * factor, scaleY: 1.5 * factor, offsetX: -4, offsetY: -3 },
      },
      { span: 2 },
    );
    expect(best.plan.sizes[0]).toEqual({ width: 256, height: 256 });
    expect(best.plan.geom).toEqual({ scaleX: 1.5, scaleY: 1.5, offsetX: -4, offsetY: -3 });
  }
});

test("二次搜寻从错误宽高和偏移恢复完整的放大网格", async () => {
  const original = fixture(347, 251);
  const scaled = inverseResize(mixed(original), { width: 486, height: 351 }, 0);
  const cut = cropFrame(scaled, { x: 5, y: 6, width: 478, height: 340 });
  const near: Plan = {
    sizes: [{ width: 348, height: 250 }],
    round: -1,
    geom: { scaleX: 1.3914, scaleY: 1.4085, offsetX: -6, offsetY: -4 },
  };
  const refined = await refineCandidate(cut, fullRegion(cut), near, { span: 3 });
  expect(refined.every((c) => c.plan.round === -1)).toBe(true);
  expect(refined[0].plan.sizes[0]).toEqual({ width: 347, height: 251 });
  expect(refined[0].plan.geom).toEqual({
    scaleX: 486 / 347,
    scaleY: 351 / 251,
    offsetX: -5,
    offsetY: -6,
  });
});

test("缩放与裁切同时发生时，开启两个开关并指定原始尺寸可联合还原", async () => {
  const W = 240,
    H = 180;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const block = ((x >> 4) + (y >> 4)) % 3 === 0 ? 45 : 0;
      data[p] = Math.min(
        235,
        40 + Math.round((140 * x) / W) + Math.round(25 * Math.sin(x / 7)) + block,
      );
      data[p + 1] = Math.min(
        235,
        60 + Math.round((120 * y) / H) + Math.round(30 * Math.cos(y / 9)) + block,
      );
      data[p + 2] = Math.min(
        235,
        90 + Math.round((80 * (x + y)) / (W + H)) + Math.round(20 * Math.sin((x - y) / 11)),
      );
      data[p + 3] = 255;
    }
  const original: Frame = { width: W, height: H, data };
  const encoded = mixed(original),
    scaled = inverseResize(encoded, { width: 300, height: 225 }, 0);
  // 缩放后裁掉一部分本体：左 14、上 10（缩放后像素），保留 278×208
  const cut = cropFrame(scaled, { x: 14, y: 10, width: 278, height: 208 });
  const results = await recoverScreenshot(
    cut,
    options(cut, { scale: true, crop: true, maxPadding: 24, target: { width: W, height: H } }),
    factory,
  );
  const best = results[0];
  expect(best.plan.sizes[best.plan.sizes.length - 1]).toEqual({ width: W, height: H });
  expect(best.plan.round).toBe(-1);
  expect(best.likely).toBe(true);
  const rendered = await renderRecovery(cut, fullRegion(cut), best.plan, factory);
  expect(rendered.width).toBe(W);
  expect(rendered.height).toBe(H);
  // 已知区域大部分像素接近原图，缺失处为白色不透明像素；统计全部不透明的白色补点
  let close = 0,
    totalKnown = 0,
    white = 0;
  for (let i = 0; i < rendered.data.length; i += 4) {
    expect(rendered.data[i + 3]).toBe(255);
    if (rendered.data[i] === 255 && rendered.data[i + 1] === 255 && rendered.data[i + 2] === 255) {
      white++;
      continue;
    }
    totalKnown++;
    const d =
      Math.abs(rendered.data[i] - original.data[i]) +
      Math.abs(rendered.data[i + 1] - original.data[i + 1]) +
      Math.abs(rendered.data[i + 2] - original.data[i + 2]);
    if (d < 60) close++;
  }
  expect(white).toBeGreaterThan(500);
  expect(totalKnown).toBeGreaterThan(W * H - white - 200);
  expect(close / Math.max(1, totalKnown)).toBeGreaterThan(0.55);
});

test("缩放与裁切同时发生且框选略不精确（多带背景又切进内容）时可自动微调", async () => {
  const W = 240,
    H = 180;
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const block = ((x >> 4) + (y >> 4)) % 3 === 0 ? 45 : 0;
      data[p] = Math.min(
        235,
        40 + Math.round((140 * x) / W) + Math.round(25 * Math.sin(x / 7)) + block,
      );
      data[p + 1] = Math.min(
        235,
        60 + Math.round((120 * y) / H) + Math.round(30 * Math.cos(y / 9)) + block,
      );
      data[p + 2] = Math.min(
        235,
        90 + Math.round((80 * (x + y)) / (W + H)) + Math.round(20 * Math.sin((x - y) / 11)),
      );
      data[p + 3] = 255;
    }
  const original: Frame = { width: W, height: H, data };
  const encoded = mixed(original),
    scaled = inverseResize(encoded, { width: 300, height: 225 }, 0);
  // 截图里既有外部浅色背景，又被裁过一块
  const outer: Frame = {
      width: 400,
      height: 320,
      data: new Uint8ClampedArray(400 * 320 * 4),
    },
    ox = 50,
    oy = 40,
    cutX = 14,
    cutY = 10,
    cutW = 278,
    cutH = 208;
  for (let i = 0; i < outer.data.length; i += 4) {
    outer.data[i] = 238;
    outer.data[i + 1] = 238;
    outer.data[i + 2] = 232;
    outer.data[i + 3] = 255;
  }
  for (let y = 0; y < cutH; y++)
    outer.data.set(
      scaled.data.subarray(((y + cutY) * 300 + cutX) * 4, ((y + cutY) * 300 + cutX + cutW) * 4),
      ((y + oy) * outer.width + ox) * 4,
    );
  const looseRegion: Region = { x: ox - 4, y: oy + 3, width: cutW + 8, height: cutH - 5 };
  const results = await recoverScreenshot(
    outer,
    options(outer, {
      region: looseRegion,
      scale: true,
      crop: true,
      maxPadding: 24,
      margin: 6,
      target: { width: W, height: H },
    }),
    factory,
  );
  const best = results[0];
  expect(best.plan.sizes[best.plan.sizes.length - 1]).toEqual({ width: W, height: H });
  expect(best.plan.round).toBe(-1);
  const rendered = await renderRecovery(outer, looseRegion, best.plan, factory);
  let close = 0;
  for (let i = 0; i < rendered.data.length; i += 4) {
    if (rendered.data[i] === 255 && rendered.data[i + 1] === 255 && rendered.data[i + 2] === 255)
      continue;
    const d =
      Math.abs(rendered.data[i] - original.data[i]) +
      Math.abs(rendered.data[i + 1] - original.data[i + 1]) +
      Math.abs(rendered.data[i + 2] - original.data[i + 2]);
    if (d < 60) close++;
  }
  expect(close / (W * H)).toBeGreaterThan(0.4);
});

test("两个开关都关闭时只按当前尺寸搜寻轮次", async () => {
  const original = fixture(123, 87),
    encoded = mixed(original);
  const results = await recoverScreenshot(
    encoded,
    options(encoded, { scale: false, crop: false, rounds: 1 }),
    factory,
  );
  expect(results[0].plan.round).toBe(-1);
  expect(results[0].likely).toBe(true);
  const rendered = await renderRecovery(encoded, fullRegion(encoded), results[0].plan, factory);
  expect(rendered.data).toEqual(original.data);
});

test("初次搜索保留更多不同候选（超过旧版 6 个上限）", async () => {
  const encoded = mixed(fixture(160, 120));
  const results = await recoverScreenshot(
    encoded,
    options(encoded, { scale: false, crop: true, maxPadding: 4 }),
    factory,
  );
  expect(results.length).toBeGreaterThan(6);
  expect(results[0].likely).toBe(true);
  expect(results[0].plan.round).toBe(-1);
});

test("锁定轮次回乱图四边遍历：纠正错误补白与偏移发花，不涂白已有像素", async () => {
  const original = fixture(200, 160),
    encoded = mixed(original);
  const noisyPlan: Plan = {
    sizes: [{ width: 200, height: 160 }],
    round: -1,
    geom: { scaleX: 1, scaleY: 1, offsetX: 1.37, offsetY: -1.42 },
    padding: { left: 18, top: 14, right: 4, bottom: 9 },
  };
  const values: number[] = [];
  const refined = await refineCandidate(
    encoded,
    fullRegion(encoded),
    noisyPlan,
    { span: 10 },
    (_stage, value) => values.push(value),
  );
  expect(values.every((v, i) => i === 0 || v >= values[i - 1])).toBe(true);
  expect(values[values.length - 1]).toBe(100);
  expect(refined.length).toBeGreaterThan(6);
  // 锁定原轮次：所有精修候选都走确认的 -1 轮
  expect(refined.every((c) => c.plan.round === -1)).toBe(true);

  const after = await renderRecovery(encoded, fullRegion(encoded), refined[0].plan, factory);
  let exactAfter = 0;
  for (let i = 0; i < after.data.length; i += 4) {
    expect(after.data[i + 3]).toBe(255);
    if (
      after.data[i] === original.data[i] &&
      after.data[i + 1] === original.data[i + 1] &&
      after.data[i + 2] === original.data[i + 2]
    )
      exactAfter++;
  }
  expect(exactAfter / (200 * 160)).toBeGreaterThan(0.95);
}, 20000);

test("四边向外加像素找回被裁切的真实宽高：只补出界缺失像素，不涂白乱图已有像素", async () => {
  const original = fixture(200, 160),
    encoded = mixed(original),
    // 乱图只剩原图列 [8, 194)、行 [6, 154)，四边各缺 8/6/6/6 列行像素
    cut = cropFrame(encoded, { x: 8, y: 6, width: 186, height: 148 });
  const wrongPlan: Plan = {
    sizes: [{ width: 188, height: 150 }],
    round: -1,
    geom: { scaleX: 1, scaleY: 1, offsetX: 1.4, offsetY: -0.6 },
    padding: { left: 10, top: 9, right: 4, bottom: 3 },
  };
  const refined = await refineCandidate(cut, fullRegion(cut), wrongPlan, { span: 13 });
  expect(refined.every((c) => c.plan.round === -1)).toBe(true);
  expect(refined[0].plan.sizes[refined[0].plan.sizes.length - 1]).toEqual({
    width: 200,
    height: 160,
  });

  const out = await renderRecovery(cut, fullRegion(cut), refined[0].plan, factory);
  let known = 0,
    close = 0,
    white = 0;
  for (let i = 0; i < out.data.length; i += 4) {
    expect(out.data[i + 3]).toBe(255);
    const isWhite = out.data[i] === 255 && out.data[i + 1] === 255 && out.data[i + 2] === 255;
    if (isWhite) white++;
    else {
      known++;
      const d =
        Math.abs(out.data[i] - original.data[i]) +
        Math.abs(out.data[i + 1] - original.data[i + 1]) +
        Math.abs(out.data[i + 2] - original.data[i + 2]);
      if (d < 60) close++;
    }
  }
  // 非补白区域基本全部来自真实原图位置；白点只出现在真正被裁掉的部分
  expect(known).toBeGreaterThan(24000);
  expect(close / known).toBeGreaterThan(0.95);
  expect(white).toBeGreaterThan(2500);
}, 30000);

test("缩放叠加裁切候选四边遍历仍锁定确认轮次，缩略图按面积平均且不放大", async () => {
  const original = fixture(200, 160),
    encoded = mixed(original),
    scaled = inverseResize(encoded, { width: 250, height: 200 }, 0),
    cut = cropFrame(scaled, { x: 18, y: 12, width: 225, height: 182 });
  const noisyPlan: Plan = {
    sizes: [{ width: 200, height: 160 }],
    round: -1,
    geom: { scaleX: 1.2525, scaleY: 1.2475, offsetX: -17.1, offsetY: -11.1 },
    padding: { left: 18, top: 11, right: 4, bottom: 8 },
  };
  const refined = await refineCandidate(cut, fullRegion(cut), noisyPlan, { span: 8 }, undefined);
  expect(refined.length).toBeGreaterThan(6);
  expect(refined.every((c) => c.plan.round === -1)).toBe(true);
  const bestImage = await renderRecovery(cut, fullRegion(cut), refined[0].plan, factory);
  expect(bestImage.width).toBe(refined[0].plan.sizes.at(-1)?.width);
  expect(bestImage.height).toBe(refined[0].plan.sizes.at(-1)?.height);
  expect(bestImage.width).toBeGreaterThanOrEqual(184);
  expect(bestImage.width).toBeLessThanOrEqual(216);

  const thumb = makeThumbnail(bestImage, 128);
  expect(thumb.width).toBe(128);
  expect(thumb.height).toBe(Math.round((128 * bestImage.height) / bestImage.width));
  const solid = fixture(300, 100);
  solid.data.fill(128);
  for (let i = 3; i < solid.data.length; i += 4) solid.data[i] = 255;
  const solidThumb = makeThumbnail(solid, 100);
  expect(solidThumb.width).toBe(100);
  expect(solidThumb.height).toBe(33);
  expect(solidThumb.data[0]).toBe(128);
  const small: Frame = {
    width: 30,
    height: 20,
    data: new Uint8ClampedArray(30 * 20 * 4).fill(200),
  };
  const smallThumb = makeThumbnail(small, 256);
  expect(smallThumb.width).toBe(30);
  expect(smallThumb.height).toBe(20);
});

test("对比轴保留有符号轮次，双向搜索并包含可达的已知尺寸，不把等比分辨率假定为真值", async () => {
  const original = fixture(104, 84);
  const source = mixed(original);
  const region = fullRegion(source);
  const make = (width: number, height: number, round: number): Plan => ({
    sizes: [{ width, height }],
    round,
    geom: { scaleX: source.width / width, scaleY: source.height / height, offsetX: 0, offsetY: 0 },
  });
  const before = make(100, 80, -1),
    current = make(102, 82, -1);
  const rows = comparisonTrials(current, before, region, 3);
  expect(rows.some((r) => r.size.width === 104 && r.size.height === 84 && r.offset > 0)).toBe(true);
  expect(rows.some((r) => r.size.width === 100 && r.size.height === 80 && r.offset < 0)).toBe(true);
  expect(rows.every((r) => Math.abs(r.geom.scaleX * r.size.width - source.width) < 1e-8)).toBe(
    true,
  );
  const backwards = comparisonTrials(current, make(104, 84, -1), region, 3);
  expect(backwards.some((r) => r.size.width === 104 && r.offset < 0)).toBe(true);
  expect(comparisonAxis(current, make(100, 80, 1), region).error).toContain("方向");
  expect(comparisonAxis(current, current, region).error).toContain("相同");
  const refined = await refineCandidate(source, region, current, {
    mode: "comparison",
    reference: before,
    span: 3,
  });
  expect(
    refined.every((c) => c.plan.round === -1 && Number.isFinite(candidateRankingScore(c))),
  ).toBe(true);
  const known = refined.find((c) => c.plan.sizes[0].width === 104 && c.plan.sizes[0].height === 84);
  expect(known).toBeDefined();
  if (!known) throw Error("未检验已知尺寸");
  const restored = await renderRecovery(source, region, known.plan, factory);
  expect(restored.data).toEqual(original.data);
  await expect(
    refineCandidate(source, region, current, {
      mode: "comparison",
      reference: make(100, 80, 1),
      span: 3,
    }),
  ).rejects.toThrow("方向");
  await expect(
    refineCandidate(source, region, current, { mode: "comparison", span: 3 }),
  ).rejects.toThrow("基准");
});
