import { gilbertD2xy, gilbertXy2d } from "./composables/useGilbert";
import { createEngine } from "./engine";

export type Size = { width: number; height: number };
export type Frame = Size & { data: Uint8ClampedArray<ArrayBuffer> };
export type Region = Size & { x: number; y: number };
export type Padding = { left: number; top: number; right: number; bottom: number };
export type Geometry = {
  scaleX: number;
  scaleY: number;
  offsetX: number;
  offsetY: number;
};
export type RecoveryOptions = {
  region: Region;
  /** 启用缩放识别与逆采样（默认 true） */
  scale?: boolean;
  /** 启用裁切／缺边补偿，缺失像素在结果中补白（默认 true） */
  crop?: boolean;
  target?: Size;
  maxPadding?: number;
  padding?: Padding;
  /** 框选边缘容差（像素，默认 6）：允许自动微调用户框选范围 */
  margin?: number;
  rounds: number;
};
export type Plan = {
  sizes: Size[];
  padding?: Padding;
  round: number;
  /** 统一几何计划：从原始截图 input 按仿射坐标采样并还原 */
  geom?: Geometry;
};
export type Candidate = {
  plan: Plan;
  /** 相对本次选中候选的尺寸倍率。 */
  dimensionFactor?: number;
  levelBest?: boolean;
  globalRank?: number;
  /** 最终排序代价（越低越好），区别于原始色差 score。 */
  rankingScore?: number;
  preferred?: boolean;
  score: number;
  baseline: number;
  ratio: number;
  coverage: number;
  pairs: number;
  likely: boolean;
};
type Peak = { cycles: number; strength: number };
type Progress = (stage: string, value: number, detail?: string) => void;
type PhaseProgress = (fraction: number, detail?: string) => void;
type Factory = () => Promise<WebAssembly.Instance>;

const MAX_PIXELS = 10_000_000;
const MAX_SIDE = 6000;
export const SCREENSHOT_RATIO = 0.78;
export const SCREENSHOT_MARGIN = 0.06;
const golden = (Math.sqrt(5) - 1) / 2;
const mod = (n: number, m: number) => ((n % m) + m) % m;
const id = (s: Size) => `${s.width}×${s.height}`;

function valid(s: Size) {
  return (
    Number.isInteger(s.width) &&
    Number.isInteger(s.height) &&
    s.width > 1 &&
    s.height > 1 &&
    s.width <= MAX_SIDE &&
    s.height <= MAX_SIDE &&
    s.width * s.height <= MAX_PIXELS
  );
}
function blank(s: Size): Frame {
  if (!valid(s)) throw new Error("尺寸超过截图搜寻限制（最大 1000 万像素，单边 6000）");
  return { ...s, data: new Uint8ClampedArray(s.width * s.height * 4) };
}
export function cropFrame(frame: Frame, region: Region): Frame {
  if (
    !valid(region) ||
    !Number.isInteger(region.x) ||
    !Number.isInteger(region.y) ||
    region.x < 0 ||
    region.y < 0 ||
    region.x + region.width > frame.width ||
    region.y + region.height > frame.height
  )
    throw new Error("有效区域超出图片边界");
  if (
    region.x === 0 &&
    region.y === 0 &&
    region.width === frame.width &&
    region.height === frame.height
  )
    return frame;
  const dest = blank(region);
  for (let y = 0; y < region.height; y++) {
    const start = ((region.y + y) * frame.width + region.x) * 4;
    dest.data.set(frame.data.subarray(start, start + region.width * 4), y * region.width * 4);
  }
  return dest;
}
function rgbDiff(data: Uint8ClampedArray, a: number, b: number) {
  return (
    Math.abs(data[a] - data[b]) +
    Math.abs(data[a + 1] - data[b + 1]) +
    Math.abs(data[a + 2] - data[b + 2])
  );
}
/** 只剔除与角点几乎完全一致的低方差边，不把一般画面边缘当背景。 */
export function detectBorder(frame: Frame): Region {
  const { width: w, height: h, data } = frame;
  const reference = [0, (w - 1) * 4, (h - 1) * w * 4, (h * w - 1) * 4];
  if (
    reference.some(
      (p) => rgbDiff(data, p, reference[0]) > 12 || Math.abs(data[p + 3] - data[3]) > 8,
    )
  )
    return { x: 0, y: 0, width: w, height: h };
  function uniform(axis: boolean, line: number) {
    const length = axis ? h : w;
    let matches = 0,
      count = 0;
    for (let i = 0; i < length; i += Math.max(1, Math.floor(length / 192))) {
      const p = (axis ? i * w + line : line * w + i) * 4;
      if (rgbDiff(data, p, 0) <= 12 && Math.abs(data[p + 3] - data[3]) <= 8) matches++;
      count++;
    }
    return matches >= count * 0.99;
  }
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0;
  const wx = Math.floor(w * 0.15),
    hy = Math.floor(h * 0.15);
  while (left < wx && uniform(true, left)) left++;
  while (right < wx && uniform(true, w - 1 - right)) right++;
  while (top < hy && uniform(false, top)) top++;
  while (bottom < hy && uniform(false, h - 1 - bottom)) bottom++;
  // 无可靠边时保留原图，纯色图不自动将边裁掉。
  if (left === wx || right === wx || top === hy || bottom === hy)
    return { x: 0, y: 0, width: w, height: h };
  return { x: left, y: top, width: w - left - right, height: h - top - bottom };
}

/** 每条轴的归一化二阶差分，保留重采样相位、抑制内容亮度差异。 */
export function samplingProfile(frame: Frame, horizontal: boolean): Float64Array {
  const { width: w, height: h, data } = frame;
  const len = horizontal ? w : h,
    other = horizontal ? h : w;
  const profile = new Float64Array(len);
  const step = horizontal ? 4 : w * 4;
  for (let j = 1; j < len - 1; j++) {
    let numerator = 0,
      denominator = 0;
    const stride = Math.max(1, Math.floor(other / 1024));
    for (let k = 0; k < other; k += stride) {
      const p = (horizontal ? k * w + j : j * w + k) * 4;
      for (let c = 0; c < 3; c++) {
        const a = data[p + c] - data[p + c - step],
          b = data[p + c + step] - data[p + c];
        numerator += Math.abs(a - b);
        denominator += Math.abs(a) + Math.abs(b);
      }
    }
    profile[j] = denominator ? numerator / denominator : 0;
  }
  profile[0] = profile[1];
  profile[len - 1] = profile[len - 2];
  return profile;
}
/** Hann窗 + 补零 FFT。频率峰只是候选，不把谐波当成唯一尺寸。 */
export function spectrumPeaks(profile: Float64Array, limit = 8): Peak[] {
  const len = profile.length;
  if (len < 16) return [];
  let n = 1;
  while (n < len * 4) n *= 2;
  const re = new Float64Array(n),
    im = new Float64Array(n);
  const mean = profile.reduce((a, b) => a + b, 0) / len;
  for (let i = 0; i < len; i++)
    re[i] = (profile[i] - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (len - 1)));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tmp = re[i];
      re[i] = re[j];
      re[j] = tmp;
    }
  }
  for (let span = 2; span <= n; span *= 2) {
    const half = span / 2,
      angle = (-2 * Math.PI) / span;
    for (let from = 0; from < n; from += span)
      for (let j = 0; j < half; j++) {
        const a = from + j,
          b = a + half,
          c = Math.cos(angle * j),
          s = Math.sin(angle * j);
        const r = re[b] * c - im[b] * s,
          q = re[b] * s + im[b] * c;
        re[b] = re[a] - r;
        im[b] = im[a] - q;
        re[a] += r;
        im[a] += q;
      }
  }
  const magnitude = Array.from({ length: n / 2 + 1 }, (_, i) => Math.hypot(re[i], im[i]));
  const floor =
    magnitude.slice(5).sort((a, b) => a - b)[Math.floor((magnitude.length - 5) * 0.65)] || 0;
  const peaks: Peak[] = [];
  for (let i = 2; i < n / 2; i++) {
    const cycles = (i * len) / n;
    if (
      cycles < 2 ||
      magnitude[i] < magnitude[i - 1] ||
      magnitude[i] < magnitude[i + 1] ||
      magnitude[i] < Math.max(0.12, floor * 4)
    )
      continue;
    const a = magnitude[i - 1],
      b = magnitude[i],
      c = magnitude[i + 1];
    const d = a - 2 * b + c,
      offset = d ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / d)) : 0;
    peaks.push({ cycles: ((i + offset) * len) / n, strength: b });
  }
  const distinct: Peak[] = [];
  for (const peak of peaks.sort((a, b) => b.strength - a.strength)) {
    if (distinct.every((p) => Math.abs(p.cycles - peak.cycles) > 2.5)) distinct.push(peak);
    if (distinct.length >= limit) break;
  }
  return distinct;
}
function axisSizes(length: number, peaks: Peak[]) {
  const scores = new Map<number, number>([[length, 0.2]]);
  const max = peaks[0]?.strength || 1;
  for (const peak of peaks) {
    const p = peak.cycles,
      strength = peak.strength / max;
    const forms: [[number, number], ...[number, number][]] = [
      [length - p, 1],
      [length + p, 1],
      [2 * p, 0.8],
      [2 * (length - p), 0.7],
      [length - 2 * p, 0.55],
      [length + 2 * p, 0.55],
      [p, 0.45],
      [2 * length - p, 0.4],
      [2 * length + p, 0.35],
    ];
    for (const [raw, weight] of forms) {
      const v = Math.round(raw);
      if (v < length * 0.45 || v > length * 2.1) continue;
      scores.set(v, Math.max(scores.get(v) || 0, weight * strength));
    }
  }
  return [...scores].sort((a, b) => b[1] - a[1]);
}
export function inferSizes(frame: Frame, limit = 18): Size[] {
  const x = axisSizes(frame.width, spectrumPeaks(samplingProfile(frame, true)));
  const y = axisSizes(frame.height, spectrumPeaks(samplingProfile(frame, false)));
  const results: (Size & { rank: number })[] = [];
  for (const [width, xs] of x)
    for (const [height, ys] of y) {
      const scaleX = width / frame.width,
        scaleY = height / frame.height;
      const mismatch = Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY);
      if (
        mismatch > Math.max(0.007, 2 / Math.min(frame.width, frame.height)) ||
        !valid({ width, height })
      )
        continue;
      results.push({
        width,
        height,
        rank: Math.min(xs, ys) * 0.65 + (xs + ys) * 0.175 - mismatch * 12,
      });
    }
  results.sort((a, b) => b.rank - a.rank);
  const sizes: Size[] = [{ width: frame.width, height: frame.height }];
  for (const s of results)
    if (!sizes.some((a) => a.width === s.width && a.height === s.height)) {
      sizes.push({ width: s.width, height: s.height });
      if (sizes.length >= limit) break;
    }
  return sizes;
}

/** 同一尺寸往返多轮时，像素位置和插值权重不变。 */
function resizeAxis(from: number, to: number, stride: number) {
  const left = new Int32Array(to),
    right = new Int32Array(to),
    weight = new Float64Array(to),
    rest = new Float64Array(to);
  for (let i = 0; i < to; i++) {
    const point = Math.max(0, Math.min(from - 1, ((i + 0.5) * from) / to - 0.5));
    const start = Math.floor(point);
    left[i] = start * stride;
    right[i] = Math.min(start + 1, from - 1) * stride;
    weight[i] = point - start;
    rest[i] = 1 - weight[i];
  }
  return { left, right, weight, rest };
}
function resizePlan(from: Size, to: Size) {
  return {
    x: resizeAxis(from.width, to.width, 4),
    y: resizeAxis(from.height, to.height, from.width * 4),
    upper: new Float64Array(to.width * 4),
    lower: new Float64Array(to.width * 4),
  };
}
function horizontal(
  src: Frame["data"],
  row: number,
  xs: ReturnType<typeof resizeAxis>,
  dest: Float64Array,
) {
  for (let x = 0, o = 0; x < xs.left.length; x++, o += 4) {
    const a = row + xs.left[x],
      b = row + xs.right[x],
      s = xs.rest[x],
      u = xs.weight[x];
    dest[o] = src[a] * s + src[b] * u;
    dest[o + 1] = src[a + 1] * s + src[b + 1] * u;
    dest[o + 2] = src[a + 2] * s + src[b + 2] * u;
    dest[o + 3] = src[a + 3] * s + src[b + 3] * u;
  }
}
function resizeInto(frame: Frame, dest: Frame, plan: ReturnType<typeof resizePlan>) {
  const src = frame.data,
    dst = dest.data,
    xs = plan.x,
    ys = plan.y;
  let upper = plan.upper,
    lower = plan.lower,
    previousUp = -1,
    previousDown = -1;
  let o = 0;
  for (let y = 0; y < dest.height; y++) {
    const up = ys.left[y],
      down = ys.right[y],
      v = ys.weight[y],
      t = ys.rest[y];
    if (up !== previousUp) {
      if (up === previousDown) {
        const oldUpper = upper;
        upper = lower;
        lower = oldUpper;
        previousDown = -1;
      } else {
        horizontal(src, up, xs, upper);
      }
      previousUp = up;
    }
    if (down !== up && down !== previousDown) {
      horizontal(src, down, xs, lower);
      previousDown = down;
    }
    // 保留旧版先横后纵的 f64 运算顺序，仅在写入最终 RGBA 时钳位取整。
    const bottom = down === up ? upper : lower;
    for (let i = 0; i < upper.length; i++, o++) dst[o] = upper[i] * t + bottom[i] * v;
  }
}

/** 临时像素缓冲只扩容、不会跨搜索任务共用；每次采样完整重写当前视图。 */
class ResizeBuffer {
  private bytes = new Uint8ClampedArray(0);

  frame(size: Size): Frame {
    if (!valid(size)) throw new Error("尺寸超过截图搜寻限制（最大 1000 万像素，单边 6000）");
    const length = size.width * size.height * 4;
    if (this.bytes.length < length) this.bytes = new Uint8ClampedArray(length);
    return { width: size.width, height: size.height, data: this.bytes.subarray(0, length) };
  }
}
function inverseScratch() {
  return { projected: new ResizeBuffer(), correction: new ResizeBuffer() };
}
function runInverseResize(
  frame: Frame,
  size: Size,
  iterations: number,
  scratch: ReturnType<typeof inverseScratch>,
  output?: ResizeBuffer,
  onStep?: (completed: number, total: number) => void,
): Frame {
  if (frame.width === size.width && frame.height === size.height) return frame;
  const estimate = output ? output.frame(size) : blank(size);
  const forward = resizePlan(frame, size);
  resizeInto(frame, estimate, forward);
  if (!iterations) return estimate;
  const backward = resizePlan(size, frame),
    projected = scratch.projected.frame(frame),
    correction = scratch.correction.frame(size);
  for (let step = 0; step < iterations; step++) {
    resizeInto(estimate, projected, backward);
    // 以 128 为有符号残差的零点，限制大残差避免过冲。
    for (let i = 0; i < projected.data.length; i++)
      projected.data[i] = 128 + (frame.data[i] - projected.data[i]) * 0.5;
    resizeInto(projected, correction, forward);
    for (let i = 0; i < estimate.data.length; i++)
      estimate.data[i] += (correction.data[i] - 128) * 2;
    onStep?.(step + 1, iterations);
  }
  return estimate;
}
/** 有限次逆投影；不能保证恢复采样时已丢失的像素。 */
export function inverseResize(frame: Frame, size: Size, iterations = 3): Frame {
  return runInverseResize(frame, size, iterations, inverseScratch());
}

// ============================================================
// 统一几何评分：原始混淆网格坐标 → 截图 input 坐标
// ============================================================

/** 只生成采样点对坐标（O(1) 内存，不构建全尺寸置换表，避免大尺寸候选占用过多内存）。 */
function pairTable(
  size: Size,
  round: number,
  maxPairs: number,
  maxAttempts = maxPairs * 50,
  distance = 1,
): Int32Array {
  const { width: w, height: h } = size,
    n = w * h,
    L = Math.round(golden * n);
  let seed = 987654321;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const out = new Int32Array(maxPairs * 8);
  let count = 0;
  for (let i = 0; i < maxAttempts && count < maxPairs; i++) {
    const x = Math.floor(rng() * (w - distance)),
      y = Math.floor(rng() * (h - distance)),
      axis = rng() < 0.5,
      xx = x + (axis ? distance : 0),
      yy = y + (axis ? 0 : distance),
      a = gilbertXy2d(x, y, w, h),
      b = gilbertXy2d(xx, yy, w, h),
      gap = a > b ? a - b : b - a;
    if (gap <= 1 || gap === n - 1) continue;
    const c = mod(a - round * L, n),
      d = mod(b - round * L, n),
      cpt = gilbertD2xy(c, w, h),
      dpt = gilbertD2xy(d, w, h),
      o = count * 8;
    out[o] = x;
    out[o + 1] = y;
    out[o + 2] = xx;
    out[o + 3] = yy;
    out[o + 4] = cpt.x;
    out[o + 5] = cpt.y;
    out[o + 6] = dpt.x;
    out[o + 7] = dpt.y;
    count++;
  }
  return count === maxPairs ? out : out.subarray(0, count * 8);
}

/**
 * 几何参数：仿射变换 (scale, offset) 把原混淆网格中心 u = offset + (x+0.5)*scale 映射到 input 边缘坐标；
 * box 是 input 中对应的可见像素窗口（整数矩形），原图可见整数列行范围由 box 与仿射关系精确推导。
 */
type Geo = Geometry & { box: Region; x0: number; x1: number; y0: number; y1: number };
type GeoInit = Geometry & { x0: number; x1: number; y0: number; y1: number };

function makeGeo(t: Geometry, box: Region, W: number, H: number): Geo {
  const x0 = Math.max(0, Math.min(W, Math.ceil((box.x - t.offsetX) / t.scaleX - 0.5))),
    x1 = Math.max(x0, Math.min(W, Math.ceil((box.x + box.width - t.offsetX) / t.scaleX - 0.5))),
    y0 = Math.max(0, Math.min(H, Math.ceil((box.y - t.offsetY) / t.scaleY - 0.5))),
    y1 = Math.max(y0, Math.min(H, Math.ceil((box.y + box.height - t.offsetY) / t.scaleY - 0.5)));
  return { ...t, box: { ...box }, x0, x1, y0, y1 };
}
function geoFromInit(input: Frame, W: number, H: number, init: GeoInit): Geo {
  const rawX = Math.round(init.offsetX + init.x0 * init.scaleX),
    rawY = Math.round(init.offsetY + init.y0 * init.scaleY),
    rawW = Math.max(8, Math.round((init.x1 - init.x0) * init.scaleX)),
    rawH = Math.max(8, Math.round((init.y1 - init.y0) * init.scaleY)),
    x = Math.max(0, Math.min(Math.max(0, input.width - 2), rawX)),
    y = Math.max(0, Math.min(Math.max(0, input.height - 2), rawY)),
    box: Region = {
      x,
      y,
      width: Math.max(2, Math.min(input.width - x, rawW)),
      height: Math.max(2, Math.min(input.height - y, rawH)),
    };
  return makeGeo(init, box, W, H);
}

class GeoScorer {
  private cache = new Map<string, Int32Array>();
  private xsOff = new Int32Array(1024);
  private ysOff = new Int32Array(1024);
  private xb = new Int32Array(1024);
  private yb = new Int32Array(1024);
  private xf = new Float64Array(1024);
  private yf = new Float64Array(1024);

  /** 四边组合先用稀疏点对，进入候选后再用粗筛、精修和终评的样本。 */
  table(
    w: number,
    h: number,
    round: number,
    tier: "probe" | "c" | "r" | "f",
    distance = 1,
  ): Int32Array {
    const key = `${w}x${h}:${round}:${tier}:${distance}`;
    let table = this.cache.get(key);
    if (!table) {
      if (this.cache.size > 240) {
        const oldest = this.cache.keys().next().value;
        if (oldest) this.cache.delete(oldest);
      }
      const size = { width: w, height: h };
      table =
        tier === "probe"
          ? pairTable(size, round, 96, 850, distance)
          : tier === "c"
            ? pairTable(size, round, 320, 2800, distance)
            : tier === "r"
              ? pairTable(size, round, 2000, 18000, distance)
              : pairTable(size, round, 8000, 64000, distance);
      this.cache.set(key, table);
    }
    return table;
  }

  score(input: Frame, size: Size, g: Geo, table: Int32Array) {
    const { width: iw, data } = input,
      { x0, x1, y0, y1 } = g,
      uw = x1 - x0,
      uh = y1 - y0;
    if (uw < 4 || uh < 4)
      return { ratio: Infinity, baseline: 0, score: Infinity, pairs: 0, coverage: 0 };
    if (this.xsOff.length < uw) this.xsOff = new Int32Array(uw * 2);
    if (this.ysOff.length < uh) this.ysOff = new Int32Array(uh * 2);
    for (let i = 0; i < uw; i++) {
      const px = Math.floor(g.offsetX + (x0 + i + 0.5) * g.scaleX);
      this.xsOff[i] = Math.max(0, Math.min(input.width - 1, px)) * 4;
    }
    for (let j = 0; j < uh; j++) {
      const py = Math.floor(g.offsetY + (y0 + j + 0.5) * g.scaleY);
      this.ysOff[j] = Math.max(0, Math.min(input.height - 1, py)) * iw * 4;
    }
    let baseline = 0,
      score = 0,
      bc = 0,
      sc = 0;
    const n = table.length;
    for (let i = 0; i < n; i += 8) {
      const ax = table[i] - x0,
        bx = table[i + 2] - x0,
        ay = table[i + 1] - y0,
        by = table[i + 3] - y0;
      if (ax >= 0 && ax < uw && bx >= 0 && bx < uw && ay >= 0 && ay < uh && by >= 0 && by < uh) {
        const a = this.ysOff[ay] + this.xsOff[ax],
          b = this.ysOff[by] + this.xsOff[bx];
        baseline += rgbDiff(data, a, b);
        bc++;
      }
      const cx = table[i + 4] - x0,
        dx = table[i + 6] - x0,
        cy = table[i + 5] - y0,
        dy = table[i + 7] - y0;
      if (cx >= 0 && cx < uw && dx >= 0 && dx < uw && cy >= 0 && cy < uh && dy >= 0 && dy < uh) {
        const c = this.ysOff[cy] + this.xsOff[cx],
          d = this.ysOff[dy] + this.xsOff[dx];
        score += rgbDiff(data, c, d);
        sc++;
      }
    }
    const bl = bc ? baseline / bc : 0,
      s = sc ? score / sc : Number.POSITIVE_INFINITY;
    return {
      ratio: bl > 0 && sc > 0 ? s / bl : Number.POSITIVE_INFINITY,
      baseline: bl,
      score: s,
      pairs: Math.min(bc, sc),
      coverage: (uw * uh) / (size.width * size.height),
    };
  }

  /** 双线性采样评分：与 gatherAffine 渲染一致，混色惩罚使精确相位（零模糊点）显著优于偏移 0.3 的伪平台点。 */
  scoreBilinear(input: Frame, size: Size, g: Geo, table: Int32Array) {
    const { width: iw, height: ih, data } = input,
      { x0, x1, y0, y1 } = g,
      uw = x1 - x0,
      uh = y1 - y0;
    if (uw < 4 || uh < 4)
      return { ratio: Infinity, baseline: 0, score: Infinity, pairs: 0, coverage: 0 };
    if (this.xb.length < uw) {
      this.xb = new Int32Array(uw * 2);
      this.xf = new Float64Array(uw * 2);
    }
    if (this.yb.length < uh) {
      this.yb = new Int32Array(uh * 2);
      this.yf = new Float64Array(uh * 2);
    }
    const maxU = iw - 1.0001,
      maxV = ih - 1.0001;
    for (let i = 0; i < uw; i++) {
      const u = Math.max(0, Math.min(maxU, g.offsetX + (x0 + i + 0.5) * g.scaleX - 0.5)),
        f = Math.floor(u);
      this.xb[i] = f * 4;
      this.xf[i] = u - f;
    }
    for (let j = 0; j < uh; j++) {
      const v = Math.max(0, Math.min(maxV, g.offsetY + (y0 + j + 0.5) * g.scaleY - 0.5)),
        f = Math.floor(v);
      this.yb[j] = f * iw * 4;
      this.yf[j] = v - f;
    }
    const diff = (ax: number, ay: number, bx: number, by: number) => {
      if (ax < 0 || ax >= uw || bx < 0 || bx >= uw || ay < 0 || ay >= uh || by < 0 || by >= uh)
        return -1;
      const pa0 = this.yb[ay] + this.xb[ax],
        pa1 = pa0 + iw * 4,
        fxA = this.xf[ax],
        fyA = this.yf[ay],
        pb0 = this.yb[by] + this.xb[bx],
        pb1 = pb0 + iw * 4,
        fxB = this.xf[bx],
        fyB = this.yf[by],
        wa00 = (1 - fxA) * (1 - fyA),
        wa10 = fxA * (1 - fyA),
        wa01 = (1 - fxA) * fyA,
        wa11 = fxA * fyA,
        wb00 = (1 - fxB) * (1 - fyB),
        wb10 = fxB * (1 - fyB),
        wb01 = (1 - fxB) * fyB,
        wb11 = fxB * fyB;
      return (
        Math.abs(
          data[pa0] * wa00 +
            data[pa0 + 4] * wa10 +
            data[pa1] * wa01 +
            data[pa1 + 4] * wa11 -
            (data[pb0] * wb00 + data[pb0 + 4] * wb10 + data[pb1] * wb01 + data[pb1 + 4] * wb11),
        ) +
        Math.abs(
          data[pa0 + 1] * wa00 +
            data[pa0 + 5] * wa10 +
            data[pa1 + 1] * wa01 +
            data[pa1 + 5] * wa11 -
            (data[pb0 + 1] * wb00 +
              data[pb0 + 5] * wb10 +
              data[pb1 + 1] * wb01 +
              data[pb1 + 5] * wb11),
        ) +
        Math.abs(
          data[pa0 + 2] * wa00 +
            data[pa0 + 6] * wa10 +
            data[pa1 + 2] * wa01 +
            data[pa1 + 6] * wa11 -
            (data[pb0 + 2] * wb00 +
              data[pb0 + 6] * wb10 +
              data[pb1 + 2] * wb01 +
              data[pb1 + 6] * wb11),
        )
      );
    };
    let baseline = 0,
      score = 0,
      bc = 0,
      sc = 0;
    for (let i = 0; i < table.length; i += 8) {
      const d0 = diff(table[i] - x0, table[i + 1] - y0, table[i + 2] - x0, table[i + 3] - y0);
      if (d0 >= 0) {
        baseline += d0;
        bc++;
      }
      const d1 = diff(table[i + 4] - x0, table[i + 5] - y0, table[i + 6] - x0, table[i + 7] - y0);
      if (d1 >= 0) {
        score += d1;
        sc++;
      }
    }
    const bl = bc ? baseline / bc : 0,
      s = sc ? score / sc : Number.POSITIVE_INFINITY;
    return {
      ratio: bl > 0 && sc > 0 ? s / bl : Number.POSITIVE_INFINITY,
      baseline: bl,
      score: s,
      pairs: Math.min(bc, sc),
      coverage: (uw * uh) / (size.width * size.height),
    };
  }
}

function rounds(limit: number) {
  const out: number[] = [];
  for (let i = 1; i <= Math.max(1, Math.min(50, Math.floor(limit) || 1)); i++) out.push(-i, i);
  return out;
}
function candidate(plan: Plan, stats: ReturnType<typeof scoreStats>): Candidate {
  return { plan, ...stats, likely: false };
}
type ScoreStats = {
  score: number;
  baseline: number;
  ratio: number;
  coverage: number;
  pairs: number;
};
function scoreStats(s: {
  score: number;
  baseline: number;
  ratio: number;
  coverage: number;
  pairs: number;
}): ScoreStats {
  return {
    score: s.score,
    baseline: s.baseline,
    ratio: s.ratio,
    coverage: s.coverage,
    pairs: s.pairs,
  };
}
function rankValue(c: { ratio: number; coverage: number }) {
  return Number.isFinite(c.ratio) ? c.ratio + (1 - c.coverage) * 0.3 : Number.POSITIVE_INFINITY;
}
/** 排行与展示使用同一数值；普通筛选仅使用归一化色差和覆盖率。 */
export function candidateRankingScore(c: Candidate) {
  return c.rankingScore ?? rankValue(c);
}

function ranked(candidates: Candidate[], geomAware = false) {
  const distinct = new Map<string, Candidate>();
  for (const c of candidates) {
    if (!Number.isFinite(c.ratio)) continue;
    const s = c.plan.sizes[c.plan.sizes.length - 1];
    if (!s) continue;
    const geomKey =
      geomAware && c.plan.geom
        ? `:${c.plan.geom.offsetX.toFixed(2)},${c.plan.geom.offsetY.toFixed(2)},${c.plan.geom.scaleX.toFixed(4)},${c.plan.geom.scaleY.toFixed(4)}`
        : "";
    const key = `${id(s)}:${c.plan.round}:${JSON.stringify(c.plan.padding || null)}${geomKey}`;
    const prior = distinct.get(key);
    if (!prior || rankValue(c) < rankValue(prior)) distinct.set(key, c);
  }
  return [...distinct.values()].sort((a, b) => rankValue(a) - rankValue(b));
}
export function markLikely(candidates: Candidate[], minCoverage = 0.8, limit = 6): Candidate[] {
  const ordered = ranked(candidates, true)
    .slice(0, limit)
    .map((c) => ({ ...c, likely: false }));
  const best = ordered[0],
    runner = ordered[1];
  if (
    best &&
    best.ratio <= SCREENSHOT_RATIO &&
    best.baseline - best.score >= 6 &&
    best.baseline >= 8 &&
    best.coverage >= minCoverage &&
    best.pairs >= 400 &&
    (!runner || runner.ratio - best.ratio >= SCREENSHOT_MARGIN)
  )
    best.likely = true;
  return ordered;
}
function neighbors(s: Size): Size[] {
  const out: Size[] = [];
  for (let x = -1; x <= 1; x++)
    for (let y = -1; y <= 1; y++)
      if (x || y) {
        const v = { width: s.width + x, height: s.height + y };
        if (valid(v)) out.push(v);
      }
  return out;
}
const legacyCoarseCache = new Map<string, Int32Array>();
function coarseTable(s: Size, round: number) {
  const key = `${s.width}x${s.height}:${round}`;
  let t = legacyCoarseCache.get(key);
  if (!t) {
    if (legacyCoarseCache.size > 120) {
      const oldest = legacyCoarseCache.keys().next().value;
      if (oldest) legacyCoarseCache.delete(oldest);
    }
    t = pairTable(s, round, 1900, 1900);
    legacyCoarseCache.set(key, t);
  }
  return t;
}
function coarse(
  frame: Frame,
  sizes: Size[],
  stepRounds: number[],
  prefix: Size[],
  tick: PhaseProgress,
): Candidate[] {
  const map = new Map<string, Size>();
  for (const s of sizes) map.set(id(s), s);
  for (const s of sizes.slice(0, 7)) for (const q of neighbors(s)) map.set(id(q), q);
  const out: Candidate[] = [];
  const total = map.size * stepRounds.length;
  let sizeIndex = 0;
  for (const s of map.values()) {
    sizeIndex++;
    for (const round of stepRounds) {
      tick(
        out.length / total,
        `尺寸 ${sizeIndex}/${map.size} · ${id(s)} · 已检查 ${out.length}/${total} 组`,
      );
      out.push(
        candidate(
          { sizes: [...prefix, s], round },
          legacySparseScore(frame, s, coarseTable(s, round)),
        ),
      );
    }
  }
  tick(1, `已检查 ${out.length}/${total} 组`);
  return ranked(out);
}
/** 旧版纯缩放链粗筛评分，供两段缩放回退路径使用。 */
function legacySparseScore(frame: Frame, size: Size, pairs: Int32Array) {
  let baseline = 0,
    score = 0,
    count = 0;
  const pixel = (x: number, y: number) => {
    x = Math.min(frame.width - 1, Math.floor(((x + 0.5) * frame.width) / size.width));
    y = Math.min(frame.height - 1, Math.floor(((y + 0.5) * frame.height) / size.height));
    return (y * frame.width + x) * 4;
  };
  for (let i = 0; i < pairs.length; i += 8) {
    const a = pixel(pairs[i], pairs[i + 1]),
      b = pixel(pairs[i + 2], pairs[i + 3]),
      c = pixel(pairs[i + 4], pairs[i + 5]),
      d = pixel(pairs[i + 6], pairs[i + 7]);
    baseline += rgbDiff(frame.data, a, b);
    score += rgbDiff(frame.data, c, d);
    count++;
  }
  baseline = count ? baseline / count : 0;
  score = count ? score / count : Number.POSITIVE_INFINITY;
  return {
    baseline,
    score,
    ratio: baseline > 0 ? score / baseline : Number.POSITIVE_INFINITY,
    pairs: count,
    coverage: 1,
  };
}
function fine(
  frame: Frame,
  chain: Size[],
  coarseResults: Candidate[],
  instance: WebAssembly.Instance,
  force: Size[],
  roundLimit: number,
  scratch: ReturnType<typeof inverseScratch>,
  output: ResizeBuffer,
  tick: PhaseProgress,
) {
  const shapes = new Map<string, Size>();
  for (const c of coarseResults.slice(0, 7)) {
    const s = c.plan.sizes[c.plan.sizes.length - 1];
    if (s) shapes.set(id(s), s);
  }
  for (const s of force.slice(0, 4)) shapes.set(id(s), s);
  const results: Candidate[] = [];
  const stepRounds = rounds(roundLimit);
  let sizeIndex = 0;
  for (const size of shapes.values()) {
    const start = sizeIndex++ / shapes.size;
    const label = `尺寸 ${sizeIndex}/${shapes.size} · ${[...chain, size].map(id).join(" → ")}`;
    const update = (fraction: number, text: string) =>
      tick(start + fraction / shapes.size, `${label} · ${text}`);
    if (!valid(size)) continue;
    update(
      0,
      frame.width === size.width && frame.height === size.height ? "沿用当前尺寸" : "开始逆采样",
    );
    const prepared = runInverseResize(frame, size, 3, scratch, output, (done, total) =>
      update(0.65 * (done / total), `逆采样 ${done}/${total}`),
    );
    update(0.65, "计算评分基准");
    const engine = createEngine(instance, size.width, size.height);
    engine.prepare(new ImageData(prepared.data, size.width, size.height));
    const baseline = engine.score(0);
    if (baseline <= 0) continue;
    for (const [index, r] of stepRounds.entries()) {
      update(
        0.75 + 0.25 * (index / stepRounds.length),
        `轮次 ${index + 1}/${stepRounds.length}（${r > 0 ? "+" : ""}${r}）`,
      );
      const score = engine.score(r);
      results.push(
        candidate(
          { sizes: [...chain, size], round: r },
          {
            baseline,
            score,
            ratio: score / baseline,
            pairs: Math.min(50000, (size.width * size.height) / 2),
            coverage: 1,
          },
        ),
      );
    }
  }
  tick(1, `尺寸 ${sizeIndex}/${shapes.size} · 已评分 ${results.length} 组`);
  return results;
}

// ============================================================
// 统一几何搜索：可叠加的缩放与缺边开关 + 框选容差
// ============================================================

function integerGrid(max: number, step: number) {
  const out: number[] = [];
  for (let v = 0; v <= max; v += step) out.push(v);
  if (max > 0 && out[out.length - 1] !== max) out.push(max);
  return out;
}

// 纯裁剪时，原宽高和左上偏移都是整数。按尺寸复用置换表，逐个检查缺边分配，
// 不让频谱尺寸池或缩放微调淘汰精确的 1:1 映射。
function integerCandidates(
  input: Frame,
  region: Region,
  opts: RecoveryOptions,
  scorer: GeoScorer,
  progress: PhaseProgress,
  steps: number[],
): Candidate[] {
  const crop = opts.crop !== false,
    fixed = crop ? opts.padding : undefined,
    max = crop ? Math.max(0, Math.min(64, Math.floor(opts.maxPadding ?? 16))) : 0;
  const totals = (length: number, target?: number, known?: number) => {
    if (known !== undefined) return !target || target === length + known ? [known] : [];
    if (!target) return integerGrid(max, 1);
    const delta = target - length;
    return delta >= 0 && delta <= max ? [delta] : [];
  };
  const widths = totals(region.width, opts.target?.width, fixed && fixed.left + fixed.right),
    heights = totals(region.height, opts.target?.height, fixed && fixed.top + fixed.bottom),
    total = widths.length * heights.length * steps.length;
  if (!total) return [];
  type Alignment = { size: Size; round: number; left: number; top: number; key: number };
  const best: Alignment[] = [];
  let checked = 0,
    last = performance.now();
  const { width: w, height: h, x, y } = region;
  const samples = total > 2000 ? 96 : 256;
  for (const dw of widths)
    for (const dh of heights) {
      const size = { width: w + dw, height: h + dh };
      if (!valid(size)) continue;
      for (const round of steps) {
        const table = pairTable(size, round, samples);
        let key = Infinity,
          left = 0,
          top = 0;
        for (let l = fixed?.left ?? 0; l <= (fixed?.left ?? dw); l++)
          for (let t = fixed?.top ?? 0; t <= (fixed?.top ?? dh); t++) {
            let sum = 0,
              count = 0;
            for (let i = 4; i < table.length; i += 8) {
              const ax = table[i] - l,
                ay = table[i + 1] - t,
                bx = table[i + 2] - l,
                by = table[i + 3] - t;
              if (ax < 0 || ax >= w || ay < 0 || ay >= h || bx < 0 || bx >= w || by < 0 || by >= h)
                continue;
              const a = ((ay + y) * input.width + ax + x) * 4,
                b = ((by + y) * input.width + bx + x) * 4;
              sum += rgbDiff(input.data, a, b);
              count++;
              // 即使剩余像素对的色差全为零，这个偏移也无法胜出。
              if (sum >= key * (count + (table.length - i - 4) / 8)) break;
            }
            if (count < samples / 4 || sum >= key * count) continue;
            key = sum / count;
            left = l;
            top = t;
          }
        if (Number.isFinite(key)) best.push({ size, round, left, top, key });
        checked++;
        if (checked === total || performance.now() - last > 120) {
          progress(checked / total, `${id(region)} · 已检查 ${checked}/${total} 组尺寸与轮次`);
          last = performance.now();
        }
      }
    }

  // 粗筛只测还原后的色差。复评加入原始色差和有效覆盖率，最后用大样本与缩放候选同口径排序。
  const evaluate = ({ size, round, left, top }: Alignment, tier: "r" | "f") => {
    const geom = { scaleX: 1, scaleY: 1, offsetX: x - left, offsetY: y - top };
    const padding = { left, top, right: size.width - w - left, bottom: size.height - h - top };
    const g = makeGeo(geom, region, size.width, size.height);
    const stats = scorer.score(input, size, g, scorer.table(size.width, size.height, round, tier));
    return candidate(
      { sizes: [size], round, geom, ...(size.width !== w || size.height !== h ? { padding } : {}) },
      stats,
    );
  };
  const shortlist = best.sort((a, b) => a.key - b.key).slice(0, 48);
  for (const item of shortlist) item.key = rankValue(evaluate(item, "r"));
  return shortlist
    .sort((a, b) => a.key - b.key)
    .slice(0, 16)
    .map((item) => evaluate(item, "f"));
}

/** 原图像素中心必须落在截图的首末采样点之间，与渲染掩码共用边界。 */
function sampleBounds(size: Size, box: Region, geom: Geometry) {
  const { width: w, height: h } = size;
  const { scaleX, scaleY } = geom,
    ox = geom.offsetX - box.x,
    oy = geom.offsetY - box.y;
  const left = Math.max(0, Math.ceil((0.5 - ox - 1e-4) / scaleX - 0.5));
  const top = Math.max(0, Math.ceil((0.5 - oy - 1e-4) / scaleY - 0.5));
  const right = Math.max(0, w - 1 - Math.floor((box.width - 0.5 - ox + 1e-4) / scaleX - 0.5));
  const bottom = Math.max(0, h - 1 - Math.floor((box.height - 0.5 - oy + 1e-4) / scaleY - 0.5));
  return {
    padding: left || top || right || bottom ? { left, top, right, bottom } : undefined,
    coverage: ((w - left - right) * (h - top - bottom)) / (w * h),
  };
}

// 恰好两倍时二阶差分的基频落在奈奎斯特频率。用相邻像素差的奇偶性识别半像素偏移。
function doubleAxis(frame: Frame, horizontal: boolean) {
  const { width, height, data } = frame;
  const n = horizontal ? width : height,
    other = horizontal ? height : width;
  const stride = horizontal ? 4 : width * 4;
  let even = 0,
    odd = 0;
  for (let j = 0; j < other; j += Math.max(1, Math.floor(other / 128))) {
    const start = horizontal ? j * width * 4 : j * 4;
    for (let i = 0; i < n - 2; i += 2) {
      const a = start + i * stride;
      even += rgbDiff(data, a, a + stride);
      odd += rgbDiff(data, a + stride, a + 2 * stride);
    }
  }
  if (Math.abs(odd - even) <= (odd + even) * 0.06) return;
  const start = even > odd ? 1 : 0;
  return { scale: 2, start, length: Math.floor((n - start) / 2) };
}

/** 放大后再截屏：频率给出可见原像素跨度，二阶差分的相位给出首个像素中心。
 * 裁切落在插值像素中间时，不能把截图宽高除以倍率后直接取整。 */
function enlargedAxis(profile: Float64Array, peak: Peak, folded: boolean) {
  const n = profile.length;
  const frequency = folded ? 1 - peak.cycles / n : peak.cycles / n;
  if (frequency < 0.2 || frequency > 0.99) return;
  const mean = profile.reduce((sum, v) => sum + v, 0) / n;
  let re = 0,
    im = 0;
  for (let i = 0; i < n; i++) {
    const angle = 2 * Math.PI * ((i + 0.5) * frequency - 0.5);
    re += (profile[i] - mean) * Math.cos(angle);
    im -= (profile[i] - mean) * Math.sin(angle);
  }
  const phase = Math.atan2(im, re) / (2 * Math.PI);
  const first = Math.ceil(phase + frequency / 2 - 0.5);
  const last = Math.floor(phase + (n - 0.5) * frequency - 0.5);
  return { scale: 1 / frequency, start: (first - phase) / frequency, length: last - first + 1 };
}

// 低对比度照片可能达不到成功提示所需的绝对色差，若优势明显也可省去昂贵的多段缩放回退。
function clearAlignment(ordered: Candidate[]) {
  const [best, runner] = ordered;
  return (
    best &&
    (best.likely ||
      (best.ratio < 0.45 &&
        best.pairs >= 400 &&
        best.coverage > 0.7 &&
        runner &&
        runner.ratio - best.ratio > 0.15))
  );
}

function* enlargementGrids(source: Frame) {
  const horizontal = samplingProfile(source, true),
    vertical = samplingProfile(source, false);
  // 采样频谱的两个镜像分别对应 1–2 倍和 2 倍以上。要求两轴能解释为同一次等比放大。
  const axes = [[doubleAxis(source, true), doubleAxis(source, false)]];
  const peaks = (profile: Float64Array) =>
    spectrumPeaks(profile, 4).filter(
      (p, _, list) => p.strength >= Math.max(profile.length * 0.012, list[0].strength * 0.5),
    );
  // 重复纹理可能盖过一条轴的缩放信号，保留能与另一轴倍率吻合的次峰。
  const peaksX = peaks(horizontal),
    peaksY = peaks(vertical);
  for (const folded of [true, false])
    for (const px of peaksX)
      for (const py of peaksY)
        axes.push([enlargedAxis(horizontal, px, folded), enlargedAxis(vertical, py, folded)]);
  for (const [x, y] of axes) {
    if (!x || !y || Math.abs(x.scale - y.scale) > 3 / Math.min(x.length, y.length)) continue;
    if (valid({ width: x.length, height: y.length })) yield { x, y };
  }
}

function enlargedCandidates(
  source: Frame,
  region: Region,
  opts: RecoveryOptions,
  scorer: GeoScorer,
  progress: Progress,
  steps: number[],
  batchSize: number,
) {
  const candidates: Candidate[] = [];
  for (const { x, y } of enlargementGrids(source)) {
    const width = x.length,
      height = y.length;
    const visible = gatherAffine(
      source,
      width,
      height,
      {
        scaleX: x.scale,
        scaleY: y.scale,
        offsetX: x.start,
        offsetY: y.start,
      },
      0,
      width,
      0,
      height,
      3,
    );
    const aligned: Candidate[] = [];
    for (let i = 0; i < steps.length; i += batchSize) {
      const batch = steps.slice(i, i + batchSize);
      aligned.push(
        ...integerCandidates(
          visible,
          { x: 0, y: 0, width, height },
          opts,
          scorer,
          (fraction, detail) =>
            progress(
              "定位放大截图的像素中心",
              30 + (8 * (i + batch.length * fraction)) / steps.length,
              detail,
            ),
          batch,
        ),
      );
      if (clearAlignment(markLikely(aligned, 0.5))) break;
    }
    for (const c of aligned) {
      const size = c.plan.sizes[0];
      const left = c.plan.padding?.left ?? 0,
        top = c.plan.padding?.top ?? 0;
      // 浏览器绘图目标宽高和截图边界为整数，以完整尺寸消除频率估计积累的亚像素误差。
      const scaleX = Math.round(size.width * x.scale) / size.width;
      const scaleY = Math.round(size.height * y.scale) / size.height;
      const offsetX = region.x + Math.round(x.start - left * scaleX);
      const offsetY = region.y + Math.round(y.start - top * scaleY);
      c.plan.geom = { scaleX, scaleY, offsetX, offsetY };
      const bounds = sampleBounds(size, region, c.plan.geom);
      c.plan.padding = bounds.padding;
      c.coverage = bounds.coverage;
      candidates.push(c);
    }
    if (clearAlignment(markLikely(candidates, 0.5))) break;
  }
  return candidates;
}

function coarseGeometries(
  input: Frame,
  source: Frame,
  region: Region,
  opts: RecoveryOptions,
): { W: number; H: number; g: Geo }[] {
  const cropOn = opts.crop !== false,
    fixed = cropOn ? opts.padding : undefined;
  const maxP = Math.max(0, Math.min(64, Math.floor(opts.maxPadding ?? 16)));
  const margin = Math.max(0, Math.min(24, Math.floor(opts.margin ?? 6)));
  const anchors: { W: number; H: number; g: Geo }[] = [],
    bulk: { W: number; H: number; g: Geo }[] = [];
  const toItem = (W: number, H: number, init: GeoInit) => {
    if (!valid({ width: W, height: H })) return null;
    const g = geoFromInit(input, W, H, init);
    if (g.x1 - g.x0 < 8 || g.y1 - g.y0 < 8) return null;
    return { W, H, g };
  };
  const push = (W: number, H: number, init: GeoInit) => {
    const item = toItem(W, H, init);
    if (item) bulk.push(item);
  };
  const anchor = (W: number, H: number, init: GeoInit) => {
    const item = toItem(W, H, init);
    if (item) anchors.push(item);
  };
  // 优先锚点全保留，普通网格均匀抽样；去重后限制总粗筛规模。
  const finish = (budget: number) => {
    const out: { W: number; H: number; g: Geo }[] = [],
      seen = new Set<string>();
    const add = (item: { W: number; H: number; g: Geo }) => {
      const { g } = item,
        key = `${item.W}x${item.H}:${g.scaleX.toFixed(4)},${g.scaleY.toFixed(4)},${Math.round(g.offsetX * 4)},${Math.round(g.offsetY * 4)}:${g.x0},${g.x1},${g.y0},${g.y1}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push(item);
    };
    for (const item of anchors) add(item);
    const restBudget = Math.max(0, budget - out.length),
      stride = Math.max(1, bulk.length / Math.max(1, restBudget));
    for (let i = 0; out.length < budget && i * stride < bulk.length; i++)
      add(bulk[Math.floor(i * stride)]);
    return out;
  };

  // 初始可见窗口：用户框选框以及按容差向内收缩的离散变体，缓解多框了外边的情况。
  const insets =
    margin >= 4 ? [0, 2, Math.min(margin, 4)] : margin >= 2 ? [0, Math.min(margin, 2)] : [0];
  const windows = insets
    .map((k) => ({
      x: region.x + k,
      y: region.y + k,
      width: region.width - 2 * k,
      height: region.height - 2 * k,
    }))
    .filter((w) => w.width >= 8 && w.height >= 8 && w.x >= 0 && w.y >= 0);

  if (!windows.length) return [];
  // scale 开启：尺寸池 = 手动目标 + 全图频谱尺寸 + 轴可见跨度加缺边总量推导出的尺寸
  const fullSizes = [...(opts.target ? [opts.target] : []), ...inferSizes(source, 20)];
  const xw = axisSizes(source.width, spectrumPeaks(samplingProfile(source, true)))
    .slice(0, 8)
    .map((e) => e[0]);
  const yh = axisSizes(source.height, spectrumPeaks(samplingProfile(source, false)))
    .slice(0, 8)
    .map((e) => e[0]);
  const sizeMap = new Map<string, { W: number; H: number; pri: number }>();
  const addSize = (W: number, H: number, pri: number) => {
    if (!valid({ width: W, height: H })) return;
    const k = `${W}x${H}`,
      old = sizeMap.get(k);
    if (!old || pri < old.pri) sizeMap.set(k, { W, H, pri });
  };
  fullSizes.forEach((s, i) => {
    addSize(s.width, s.height, i * 0.4);
  });
  const stepT = maxP <= 10 ? 1 : maxP <= 24 ? 2 : 4;
  for (let i = 0; i < Math.min(6, xw.length); i++)
    for (let j = 0; j < Math.min(6, yh.length); j++)
      for (const tw of integerGrid(maxP, stepT))
        for (const th of integerGrid(maxP, stepT))
          addSize(xw[i] + tw, yh[j] + th, i + j + tw / Math.max(1, maxP) + th / Math.max(1, maxP));
  if (opts.target) addSize(opts.target.width, opts.target.height, -1000);
  addSize(source.width, source.height, -500);
  const sizeLimit = !cropOn ? 28 : 36;
  const sizes = opts.target
    ? [opts.target]
    : [...sizeMap.values()]
        .sort((a, b) => a.pri - b.pri)
        .slice(0, sizeLimit)
        .map((s) => ({ width: s.W, height: s.H }));

  if (!cropOn) {
    for (const w of windows)
      for (const s of sizes) {
        const scaleX = w.width / s.width,
          scaleY = w.height / s.height;
        push(s.width, s.height, {
          scaleX,
          scaleY,
          offsetX: w.x,
          offsetY: w.y,
          x0: 0,
          x1: s.width,
          y0: 0,
          y1: s.height,
        });
      }
    return finish(6_000);
  }

  if (fixed) {
    for (const w of windows)
      for (const s of sizes.slice(0, 28)) {
        const uw = s.width - fixed.left - fixed.right,
          uh = s.height - fixed.top - fixed.bottom;
        if (uw < 8 || uh < 8) continue;
        const scaleX = w.width / uw,
          scaleY = w.height / uh;
        push(s.width, s.height, {
          scaleX,
          scaleY,
          offsetX: w.x - fixed.left * scaleX,
          offsetY: w.y - fixed.top * scaleY,
          x0: fixed.left,
          x1: s.width - fixed.right,
          y0: fixed.top,
          y1: s.height - fixed.bottom,
        });
      }
    return finish(6_000);
  }

  // 零缺边候选全部作为锚点保留，保证纯缩放不被缺边网格淹没。
  for (const w of windows)
    for (const s of sizes.slice(0, 24)) {
      const scaleX = w.width / s.width,
        scaleY = w.height / s.height;
      anchor(s.width, s.height, {
        scaleX,
        scaleY,
        offsetX: w.x,
        offsetY: w.y,
        x0: 0,
        x1: s.width,
        y0: 0,
        y1: s.height,
      });
    }

  if (opts.target) {
    // 指定原始尺寸时，对该尺寸做细密的整数缺边分配（作为锚点优先保留）。
    const s = opts.target,
      w = windows[0],
      stepOne = Math.ceil(Math.max(1, maxP) / 16),
      lVals = integerGrid(maxP, stepOne);
    for (const L of lVals)
      for (const R of lVals) {
        if (L + R > maxP || s.width - L - R < 12) continue;
        for (const T of lVals)
          for (const B of lVals) {
            if (T + B > maxP || s.height - T - B < 12) continue;
            const uw = s.width - L - R,
              uh = s.height - T - B,
              scaleX = w.width / uw,
              scaleY = w.height / uh;
            anchor(s.width, s.height, {
              scaleX,
              scaleY,
              offsetX: w.x - L * scaleX,
              offsetY: w.y - T * scaleY,
              x0: L,
              x1: s.width - R,
              y0: T,
              y1: s.height - B,
            });
          }
      }
    return finish(22_000);
  }

  // 自动尺寸缺边粗筛：交错相位步进覆盖不同缺边总量，同时保留整数细分分配用于小缺边精确定位。
  const stepL = maxP <= 10 ? 2 : maxP <= 24 ? 3 : 6;
  const lVals = integerGrid(maxP, stepL);
  for (let si = 0; si < sizes.length; si++) {
    const s = sizes[si],
      w = windows[0];
    for (const L of lVals)
      for (const R of lVals) {
        if (L + R > maxP || s.width - L - R < 12) continue;
        for (const T of lVals)
          for (const B of lVals) {
            if (T + B > maxP || s.height - T - B < 12) continue;
            const uw = s.width - L - R,
              uh = s.height - T - B,
              scaleX = w.width / uw,
              scaleY = w.height / uh;
            push(s.width, s.height, {
              scaleX,
              scaleY,
              offsetX: w.x - L * scaleX,
              offsetY: w.y - T * scaleY,
              x0: L,
              x1: s.width - R,
              y0: T,
              y1: s.height - B,
            });
          }
      }
  }
  return finish(22_000);
}

function refineGeometry(
  input: Frame,
  W: number,
  H: number,
  g0: Geo,
  round: number,
  margin: number,
  scorer: GeoScorer,
  fixedPadding?: Padding,
) {
  const size = { width: W, height: H };
  let g: Geo = fixedPadding
      ? {
          ...g0,
          x0: fixedPadding.left,
          x1: W - fixedPadding.right,
          y0: fixedPadding.top,
          y1: H - fixedPadding.bottom,
        }
      : { ...g0 },
    box: Region = { ...g0.box };
  const table = scorer.table(W, H, round, "r");
  let best = scorer.score(input, size, g, table);
  const evalG = (t: Geometry, nextBox: Region, minGain = 1e-6) => {
    if (
      nextBox.x < 0 ||
      nextBox.y < 0 ||
      nextBox.x + nextBox.width > input.width ||
      nextBox.y + nextBox.height > input.height ||
      nextBox.width < 8 ||
      nextBox.height < 8 ||
      t.scaleX < 0.05 ||
      t.scaleY < 0.05
    )
      return;
    const ng = fixedPadding
      ? {
          ...t,
          box: { ...nextBox },
          x0: fixedPadding.left,
          x1: W - fixedPadding.right,
          y0: fixedPadding.top,
          y1: H - fixedPadding.bottom,
        }
      : makeGeo(t, nextBox, W, H);
    if (ng.x1 - ng.x0 < 8 || ng.y1 - ng.y0 < 8 || ng.x0 < 0 || ng.x1 > W || ng.y0 < 0 || ng.y1 > H)
      return;
    const s = scorer.score(input, size, ng, table);
    if (s.pairs < 80) return;
    if (rankValue({ ratio: s.ratio, coverage: s.coverage }) < rankValue(best) - minGain) {
      g = ng;
      box = { ...nextBox };
      best = s;
    }
  };
  const transform = (over: Partial<Geometry> = {}): Geometry => ({
    scaleX: g.scaleX,
    scaleY: g.scaleY,
    offsetX: g.offsetX,
    offsetY: g.offsetY,
    ...over,
  });

  // 1) 二维联合偏移扫描，落入精确对齐盆地
  const radius = Math.min(3, Math.max(2, margin * 0.5));
  for (const [rad, st] of [
    [radius, 1],
    [0.5, 0.25],
  ] as const) {
    const baseOffsetX = g.offsetX,
      baseOffsetY = g.offsetY;
    for (let dx = -rad; dx <= rad + 1e-9; dx += st)
      for (let dy = -rad; dy <= rad + 1e-9; dy += st)
        evalG(transform({ offsetX: baseOffsetX + dx, offsetY: baseOffsetY + dy }), box);
  }

  // 2) 缩放微调（先试等比缩放补偿整体比例偏差，再试分轴微调，围绕中心缩放补偿偏移）
  for (const rel of [0.004, 0.0015, 0.0005]) {
    const cx = (g.x0 + g.x1) / 2,
      cy = (g.y0 + g.y1) / 2,
      baseScaleX = g.scaleX,
      baseScaleY = g.scaleY,
      baseOffsetX = g.offsetX,
      baseOffsetY = g.offsetY,
      midX = baseOffsetX + (cx + 0.5) * baseScaleX,
      midY = baseOffsetY + (cy + 0.5) * baseScaleY;
    for (const k of [-2, -1, 1, 2]) {
      const f = 1 + k * rel,
        nsx = baseScaleX * f,
        nsy = baseScaleY * f;
      evalG(transform({ scaleX: nsx, offsetX: midX - (cx + 0.5) * nsx }), box);
      evalG(transform({ scaleY: nsy, offsetY: midY - (cy + 0.5) * nsy }), box);
      evalG(
        transform({
          scaleX: nsx,
          scaleY: nsy,
          offsetX: midX - (cx + 0.5) * nsx,
          offsetY: midY - (cy + 0.5) * nsy,
        }),
        box,
      );
    }
    for (const kx of [-1, 1])
      for (const ky of [-1, 1]) {
        const nsx = baseScaleX * (1 + kx * rel),
          nsy = baseScaleY * (1 + ky * rel);
        evalG(
          transform({
            scaleX: nsx,
            scaleY: nsy,
            offsetX: midX - (cx + 0.5) * nsx,
            offsetY: midY - (cy + 0.5) * nsy,
          }),
          box,
        );
      }
    const cur = { offsetX: g.offsetX, offsetY: g.offsetY };
    for (const dx of [-0.2, 0, 0.2])
      for (const dy of [-0.2, 0, 0.2])
        evalG(transform({ offsetX: cur.offsetX + dx, offsetY: cur.offsetY + dy }), box);
  }
  // 3) 可见窗口矩形在单次精修内保持固定（避免贪心啃掉边缘真实像素），只做末尾轻抛光偏移。
  const lastX = g.offsetX,
    lastY = g.offsetY;
  for (const dx of [-0.15, 0, 0.15])
    for (const dy of [-0.15, 0, 0.15])
      evalG(transform({ offsetX: lastX + dx, offsetY: lastY + dy }), box);

  // 4) 双线性微抛光：消除整数 floor 采样的 [0,1) 平台期模糊，把相位推到零混色精确点
  let bilG = g,
    bilBest = scorer.scoreBilinear(input, size, g, table).ratio;
  if (Number.isFinite(bilBest))
    for (const dx of [-0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35])
      for (const dy of [-0.35, -0.2, -0.1, 0, 0.1, 0.2, 0.35]) {
        const t = transform({ offsetX: lastX + dx, offsetY: lastY + dy }),
          ng: Geo = fixedPadding
            ? {
                ...t,
                box: { ...box },
                x0: fixedPadding.left,
                x1: W - fixedPadding.right,
                y0: fixedPadding.top,
                y1: H - fixedPadding.bottom,
              }
            : makeGeo(t, box, W, H);
        if (ng.x1 - ng.x0 < 8 || ng.y1 - ng.y0 < 8) continue;
        const r = scorer.scoreBilinear(input, size, ng, table).ratio;
        if (Number.isFinite(r) && r < bilBest - 1e-4) {
          bilBest = r;
          bilG = ng;
        }
      }
  g = bilG;

  const fineStats = scorer.score(input, size, g, scorer.table(W, H, round, "f")),
    key =
      fineStats.pairs < 80 || !Number.isFinite(fineStats.ratio)
        ? 100
        : fineStats.ratio + (1 - fineStats.coverage) * 0.25;
  return { W, H, g, round, key };
}

async function searchUnified(
  input: Frame,
  source: Frame,
  region: Region,
  opts: RecoveryOptions,
  progress: Progress,
): Promise<Candidate[]> {
  const scaleOn = opts.scale !== false,
    cropOn = opts.crop !== false,
    minCoverage = cropOn ? 0.5 : 0.8,
    margin = Math.max(0, Math.min(24, Math.floor(opts.margin ?? 6)));
  progress(
    "生成几何候选",
    2,
    `${id(source)} · 缩放${scaleOn ? "开" : "关"} 缺边${cropOn ? "开" : "关"}`,
  );
  const scorer = new GeoScorer();
  const finals: Candidate[] = [];
  const windows = [region];
  if (margin && cropOn) {
    const box = detectBorder(source);
    const insets = [
      box.x,
      box.y,
      source.width - box.x - box.width,
      source.height - box.y - box.height,
    ];
    if (insets.some(Boolean) && Math.max(...insets) <= margin)
      windows.push({ ...box, x: region.x + box.x, y: region.y + box.y });
  }
  // 大范围按轮次分批，避免一次存放几十万组结果。强信号命中后直接保留整数像素。
  const steps = rounds(opts.rounds);
  const batchSize =
    !cropOn || opts.target || opts.padding ? steps.length : (opts.maxPadding ?? 16) > 24 ? 2 : 6;
  for (let i = 0; i < steps.length; i += batchSize) {
    const batch = steps.slice(i, i + batchSize);
    for (const [j, box] of windows.entries()) {
      const update: PhaseProgress = (fraction, detail) => {
        const done = i + batch.length * ((j + fraction) / windows.length);
        progress("检查原比例裁剪", 2 + (28 * done) / steps.length, detail);
      };
      finals.push(...integerCandidates(input, box, opts, scorer, update, batch));
    }
    const exact = markLikely(finals, minCoverage, 16);
    if (exact[0]?.likely && exact[0].ratio <= 0.5) return exact;
  }
  if (!scaleOn) return markLikely(finals, minCoverage, 16);
  if (cropOn && !opts.padding) {
    finals.push(...enlargedCandidates(source, region, opts, scorer, progress, steps, batchSize));
    const enlarged = markLikely(finals, minCoverage, 24);
    if (clearAlignment(enlarged)) return enlarged;
  }
  const geoList = coarseGeometries(input, source, region, opts);
  const stepRounds = rounds(Math.min(opts.rounds, 2));
  type Rough = { W: number; H: number; g: Geo; r: number; key: number };
  const rough: Rough[] = [];
  const total = geoList.length * stepRounds.length;
  let done = 0,
    lastReport = performance.now();
  for (const item of geoList) {
    for (const r of stepRounds) {
      const s = scorer.score(
        input,
        { width: item.W, height: item.H },
        item.g,
        scorer.table(item.W, item.H, r, "c"),
      );
      const key =
        s.pairs < 80 || !Number.isFinite(s.ratio) ? 100 : s.ratio + (1 - s.coverage) * 0.25;
      rough.push({ W: item.W, H: item.H, g: item.g, r, key });
      done++;
    }
    const now = performance.now();
    if (done === stepRounds.length || done % 128 === 0 || now - lastReport > 150) {
      lastReport = now;
      progress(
        "粗筛几何候选",
        38 + (12 * done) / Math.max(1, total),
        `${id(source)} · 已检查 ${done}/${total} 组`,
      );
    }
  }
  rough.sort((a, b) => a.key - b.key);
  const groupCount = new Map<string, number>(),
    seeds: Rough[] = [],
    seen = new Set<string>();
  for (const item of rough) {
    const gk = `${item.W}x${item.H}:${item.r}`,
      gc = groupCount.get(gk) || 0;
    if (gc >= 2) continue;
    const g = item.g,
      k = `${gk}:${Math.round(g.offsetX / 1.5)},${Math.round(g.offsetY / 1.5)},${Math.round(g.scaleX * 80)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    groupCount.set(gk, gc + 1);
    seeds.push(item);
    if (seeds.length >= 48) break;
  }

  const fixedPad = cropOn ? opts.padding : undefined;
  const refined: { W: number; H: number; g: Geo; round: number; key: number }[] = [];
  for (let i = 0; i < seeds.length; i++) {
    const s = seeds[i];
    refined.push(refineGeometry(input, s.W, s.H, s.g, s.r, margin, scorer, fixedPad));
    if (i % 6 === 0) {
      const cur = refined[refined.length - 1];
      progress(
        "精修几何参数",
        52 + (23 * (i + 1)) / Math.max(1, seeds.length),
        `已精修 ${i + 1}/${seeds.length} 组 · ${id({ width: cur.W, height: cur.H })}`,
      );
    }
  }

  // 最优结果附近的尺寸 ±1 邻域补查，避免整数宽高差 1 像素导致曲线置换错位。
  const prelim = [...refined].sort((a, b) => a.key - b.key);
  if (!opts.target) {
    for (const b of prelim.slice(0, 4))
      for (const [dW, dH] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const W = b.W + dW,
          H = b.H + dH;
        if (!valid({ width: W, height: H })) continue;
        const g = makeGeo(b.g, b.g.box, W, H);
        refined.push(refineGeometry(input, W, H, g, b.round, margin, scorer, fixedPad));
      }
  }

  refined.sort((a, b) => a.key - b.key);
  const uniq: { W: number; H: number; g: Geo; round: number }[] = [];
  for (const c of refined) {
    const dup = uniq.some(
      (u) =>
        u.W === c.W &&
        u.H === c.H &&
        Math.abs(u.g.offsetX - c.g.offsetX) < 0.5 &&
        Math.abs(u.g.offsetY - c.g.offsetY) < 0.5 &&
        Math.abs(u.g.scaleX - c.g.scaleX) < 0.0015 &&
        u.g.x0 === c.g.x0 &&
        u.g.y0 === c.g.y0 &&
        u.g.x1 === c.g.x1 &&
        u.g.y1 === c.g.y1,
    );
    if (!dup) uniq.push(c);
    if (uniq.length >= 40) break;
  }

  const exactR = rounds(opts.rounds);
  const allItems: { u: (typeof uniq)[number]; r: number; pre: number }[] = [];
  for (const u of uniq)
    for (const r of exactR) {
      const size = { width: u.W, height: u.H },
        s = scorer.score(input, size, u.g, scorer.table(u.W, u.H, r, "c")),
        pre = s.pairs < 60 || !Number.isFinite(s.ratio) ? 100 : s.ratio + (1 - s.coverage) * 0.25;
      allItems.push({ u, r, pre });
    }
  allItems.sort((a, b) => a.pre - b.pre);
  // 轮数较大时用粗对表预筛，避免大样本对表数量爆炸；同时保留每个 (尺寸, 轮次) 最多 3 组几何
  const fineItems: { u: (typeof uniq)[number]; r: number }[] = [];
  const shapeCounts = new Map<string, number>();
  for (const item of allItems) {
    const sk = `${item.u.W}x${item.u.H}:${item.r}`,
      count = shapeCounts.get(sk) || 0;
    if (count >= 3) continue;
    shapeCounts.set(sk, count + 1);
    fineItems.push(item);
    if (fineItems.length >= 80) break;
  }
  // 按尺寸和轮次组织 pair 表，避免大轮数范围缓存膨胀
  for (let index = 0; index < fineItems.length; index++) {
    const { u, r } = fineItems[index];
    if (index % 4 === 0)
      progress(
        "大样本精评候选",
        76 + (23 * index) / Math.max(1, fineItems.length),
        `已精评 ${index}/${fineItems.length} 组`,
      );
    const size = { width: u.W, height: u.H },
      table = scorer.table(size.width, size.height, r, "f");
    const s = scorer.score(input, size, u.g, table);
    if (s.pairs < 100 || !Number.isFinite(s.ratio)) continue;
    const padding: Padding = fixedPad ?? {
      left: u.g.x0,
      top: u.g.y0,
      right: u.W - u.g.x1,
      bottom: u.H - u.g.y1,
    };
    const hasPad = padding.left + padding.right + padding.top + padding.bottom > 0;
    finals.push(
      candidate(
        {
          sizes: [size],
          round: r,
          geom: {
            scaleX: u.g.scaleX,
            scaleY: u.g.scaleY,
            offsetX: u.g.offsetX,
            offsetY: u.g.offsetY,
          },
          ...(cropOn && hasPad ? { padding } : {}),
        },
        scoreStats(s),
      ),
    );
  }
  progress("几何候选排序完成", 99, `已精评 ${finals.length} 组`);
  // 先按 (尺寸, 轮次) 归并最优几何判信，避免同一尺寸近似偏移的孪生候选挤占亚军位置导致领先差失效；
  // 展示列表保留更多不同几何候选（最多 36 项），供用户直接看图挑选方向。
  const bestByShape = new Map<string, Candidate>();
  for (const c of finals) {
    const s = c.plan.sizes[c.plan.sizes.length - 1],
      key = `${id(s)}:${c.plan.round}`,
      prior = bestByShape.get(key);
    if (!prior || rankValue(c) < rankValue(prior)) bestByShape.set(key, c);
  }
  const shaped = markLikely([...bestByShape.values()], minCoverage);
  return ranked(finals, true)
    .slice(0, 36)
    .map((c, index) => ({ ...c, likely: index === 0 && !!shaped[0]?.likely }));
}

async function searchScaleChain(
  source: Frame,
  opts: RecoveryOptions,
  factory: Factory,
  progress: Progress,
): Promise<Candidate[]> {
  progress("分析采样频谱", 3, id(source));
  const dimensions = inferSizes(source);
  const manual = opts.target ? [opts.target] : [];
  const initial = opts.target ? manual : dimensions;
  const stepRounds = rounds(Math.min(opts.rounds, 2));
  const phase =
    (stage: string, from: number, to: number, context?: string): PhaseProgress =>
    (fraction, detail) =>
      progress(stage, from + (to - from) * fraction, [context, detail].filter(Boolean).join(" · "));
  const direct = opts.target
    ? []
    : coarse(source, initial, stepRounds, [], phase("筛选可能尺寸", 6, 26));
  progress("准备精评", 26);
  const instance = await factory();
  const scratch = inverseScratch(),
    fineBuffer = new ResizeBuffer();
  const results = fine(
    source,
    [],
    direct,
    instance,
    initial,
    opts.rounds,
    scratch,
    fineBuffer,
    phase("精评直接恢复", 26, 46),
  );
  const confidentlyFinished = () => {
    const best = markLikely(results)[0];
    return best?.likely && best.ratio <= 0.72;
  };
  if (confidentlyFinished()) return markLikely(results, 0.8, 24);
  const intermediates = dimensions
    .filter((s) => s.width !== source.width || s.height !== source.height)
    .slice(0, 2);
  const intermediateBuffer = new ResizeBuffer();
  for (let i = 0; i < intermediates.length; i++) {
    const intermediate = intermediates[i];
    const span = 52 / intermediates.length,
      from = 46 + i * span;
    const context = `中间尺寸 ${i + 1}/${intermediates.length} · ${id(source)} → ${id(intermediate)}`;
    const invert = phase("逆推中间尺寸", from, from + span * 0.25, context);
    invert(0, "开始逆采样");
    const stage = runInverseResize(
      source,
      intermediate,
      5,
      scratch,
      intermediateBuffer,
      (done, total) => invert(done / total, `逆采样 ${done}/${total}`),
    );
    progress("分析中间尺寸", from + span * 0.25, context);
    const stageSizes = opts.target
      ? manual
      : [...inferSizes(stage, 12), ...dimensions.slice(0, 5)].filter(
          (s) =>
            (s.width !== source.width || s.height !== source.height) &&
            (s.width !== intermediate.width || s.height !== intermediate.height),
        );
    const coarseResults = opts.target
      ? []
      : coarse(
          stage,
          stageSizes,
          stepRounds,
          [intermediate],
          phase("筛选中间尺寸候选", from + span * 0.27, from + span * 0.55, context),
        );
    results.push(
      ...fine(
        stage,
        [intermediate],
        coarseResults,
        instance,
        stageSizes,
        opts.rounds,
        scratch,
        fineBuffer,
        phase("精评中间尺寸候选", from + span * 0.55, from + span, context),
      ),
    );
    if (i + 1 < intermediates.length && confidentlyFinished()) return markLikely(results, 0.8, 24);
  }
  return markLikely(results, 0.8, 24);
}

export async function recoverScreenshot(
  input: Frame,
  opts: RecoveryOptions,
  factory: Factory,
  progress: Progress = () => {},
) {
  if (!valid(input) || input.data.length !== input.width * input.height * 4)
    throw new Error("截图尺寸无效或超过限制");
  let highest = 0;
  const report: Progress = (stage, value, detail) => {
    const next = Math.max(highest, Math.min(100, Math.max(0, value)));
    highest = next;
    progress(stage, next, detail);
  };
  report("准备截图", 1);
  const source = cropFrame(input, opts.region);
  if (opts.target && !valid(opts.target)) throw new Error("指定尺寸无效或超过限制");
  if (opts.padding) {
    if (Object.values(opts.padding).some((v) => !Number.isInteger(v) || v < 0 || v > 512))
      throw new Error("四边缺失像素须为 0–512 的整数");
  }
  if (opts.rounds !== undefined && (!Number.isFinite(opts.rounds) || opts.rounds < 1))
    throw new Error("搜索轮数须为不小于 1 的整数");

  const canChain = opts.scale !== false && !(opts.crop !== false && opts.padding);
  const unified = await searchUnified(input, source, opts.region, opts, (stage, value, detail) =>
    report(stage, canChain ? value * 0.75 : value, detail),
  );
  const top = unified[0];
  let result = unified;
  // 缩放开启且几何搜索未找到较可信候选时，回退多段缩放链搜寻，兼容纯多次缩放截图。
  if (canChain && !clearAlignment(unified)) {
    const chained = await searchScaleChain(source, opts, factory, (stage, value, detail) =>
      report(stage, 75 + value * 0.24, detail),
    );
    const cBest = chained[0];
    if (cBest?.likely && (!top || rankValue(cBest) < rankValue(top)))
      result = ranked([...chained, ...unified], true).slice(0, 36);
    else {
      const byPlan = new Map<string, Candidate>();
      for (const c of [...unified, ...chained]) {
        const s = c.plan.sizes[c.plan.sizes.length - 1];
        const k = `${s ? id(s) : ""}:${c.plan.round}:${c.plan.geom ? "geo" : "chain"}:${c.plan.geom?.offsetX.toFixed(1) ?? ""},${c.plan.geom?.offsetY.toFixed(1) ?? ""}`;
        const prev = byPlan.get(k);
        if (!prev || rankValue(c) < rankValue(prev)) byPlan.set(k, c);
      }
      result = markLikely([...byPlan.values()], opts.crop !== false ? 0.5 : 0.8, 36);
    }
  }
  report("候选排序完成", 100, `候选 ${result.length} 项`);
  return result;
}

/** 仿射双线性采样（带有限次反向投影残差修正），将可见部分还原到原混淆网格坐标。 */
function gatherAffine(
  input: Frame,
  W: number,
  H: number,
  g: Geometry,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  iterations: number,
): Frame {
  const dest = blank({ width: W, height: H }),
    uw = x1 - x0,
    uh = y1 - y0,
    iw = input.width,
    ih = input.height;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const u = g.offsetX + (x + 0.5) * g.scaleX - 0.5,
        v = g.offsetY + (y + 0.5) * g.scaleY - 0.5;
      sampleInto(dest.data, (y * W + x) * 4, input.data, iw, ih, u, v);
    }
  if (!iterations || uw < 4 || uh < 4) return dest;

  // 只覆盖有效可见矩形区域：残差在 input 包围盒内计算，回投到原网格可见区。
  const uStart = g.offsetX + (x0 + 0.5) * g.scaleX - 0.5,
    uEnd = g.offsetX + (x1 - 0.5) * g.scaleX - 0.5,
    vStart = g.offsetY + (y0 + 0.5) * g.scaleY - 0.5,
    vEnd = g.offsetY + (y1 - 0.5) * g.scaleY - 0.5;
  const bx = Math.max(0, Math.min(iw - 2, Math.floor(uStart))),
    by = Math.max(0, Math.min(ih - 2, Math.floor(vStart))),
    bx1 = Math.max(bx + 2, Math.min(iw, Math.ceil(uEnd) + 2)),
    by1 = Math.max(by + 2, Math.min(ih, Math.ceil(vEnd) + 2)),
    bw = bx1 - bx,
    bh = by1 - by;
  if (bw * bh > MAX_PIXELS || bw * bh > 6_000_000) return dest;
  const estSub: Frame = { width: uw, height: uh, data: new Uint8ClampedArray(uw * uh * 4) };
  for (let y = 0; y < uh; y++)
    estSub.data.set(
      dest.data.subarray(((y + y0) * W + x0) * 4, ((y + y0) * W + x1) * 4),
      y * uw * 4,
    );
  const residual = new Float64Array(bw * bh * 3);
  // 每次迭代：estSub → input 包围盒前向投影求残差，再把残差按同一采样位置回投更新 estSub。
  for (let step = 0; step < iterations; step++) {
    for (let py = 0; py < bh; py++)
      for (let px = 0; px < bw; px++) {
        const gx = (bx + px + 0.5 - g.offsetX) / g.scaleX - 0.5 - x0,
          gy = (by + py + 0.5 - g.offsetY) / g.scaleY - 0.5 - y0,
          si = (py * bw + px) * 3,
          ii = ((by + py) * iw + (bx + px)) * 4;
        const val = sampleFloat(estSub.data, uw, uh, gx, gy);
        residual[si] = input.data[ii] - val[0];
        residual[si + 1] = input.data[ii + 1] - val[1];
        residual[si + 2] = input.data[ii + 2] - val[2];
      }
    for (let y = 0; y < uh; y++)
      for (let x = 0; x < uw; x++) {
        // estSub 列 x（对应原网格 x0+x）中心在 input 边缘坐标中的位置
        const localU = g.offsetX + (x0 + x + 0.5) * g.scaleX - bx - 0.5,
          localV = g.offsetY + (y0 + y + 0.5) * g.scaleY - by - 0.5;
        const di = (y * uw + x) * 4;
        for (let c = 0; c < 3; c++)
          estSub.data[di + c] += sampleResidual(residual, bw, bh, localU, localV, c) * 0.8;
      }
  }
  for (let y = 0; y < uh; y++)
    dest.data.set(estSub.data.subarray(y * uw * 4, (y + 1) * uw * 4), ((y + y0) * W + x0) * 4);
  return dest;
}
function sampleFloat(src: Uint8ClampedArray, w: number, h: number, u: number, v: number) {
  const uc = Math.max(0, Math.min(w - 1.0001, u)),
    vc = Math.max(0, Math.min(h - 1.0001, v)),
    x0 = Math.floor(uc),
    y0 = Math.floor(vc),
    fx = uc - x0,
    fy = vc - y0,
    p0 = (y0 * w + x0) * 4,
    p1 = p0 + 4,
    p2 = p0 + w * 4,
    p3 = p2 + 4,
    out = [0, 0, 0];
  for (let c = 0; c < 3; c++)
    out[c] =
      src[p0 + c] * (1 - fx) * (1 - fy) +
      src[p1 + c] * fx * (1 - fy) +
      src[p2 + c] * (1 - fx) * fy +
      src[p3 + c] * fx * fy;
  return out;
}
function sampleResidual(src: Float64Array, w: number, h: number, u: number, v: number, c: number) {
  const uc = Math.max(0, Math.min(w - 1.0001, u)),
    vc = Math.max(0, Math.min(h - 1.0001, v)),
    x0 = Math.floor(uc),
    y0 = Math.floor(vc),
    fx = uc - x0,
    fy = vc - y0,
    p0 = (y0 * w + x0) * 3 + c,
    p1 = p0 + 3,
    p2 = p0 + w * 3,
    p3 = p2 + 3;
  return (
    src[p0] * (1 - fx) * (1 - fy) +
    src[p1] * fx * (1 - fy) +
    src[p2] * (1 - fx) * fy +
    src[p3] * fx * fy
  );
}
function sampleInto(
  dst: Uint8ClampedArray,
  di: number,
  src: Uint8ClampedArray,
  iw: number,
  ih: number,
  u: number,
  v: number,
) {
  const uc = Math.max(0, Math.min(iw - 1.0001, u)),
    vc = Math.max(0, Math.min(ih - 1.0001, v)),
    x0 = Math.floor(uc),
    y0 = Math.floor(vc),
    fx = uc - x0,
    fy = vc - y0,
    p00 = (y0 * iw + x0) * 4,
    p10 = p00 + 4,
    p01 = p00 + iw * 4,
    p11 = p01 + 4;
  for (let c = 0; c < 4; c++) {
    const top = src[p00 + c] * (1 - fx) + src[p10 + c] * fx,
      bot = src[p01 + c] * (1 - fx) + src[p11 + c] * fx;
    dst[di + c] = top * (1 - fy) + bot * fy;
  }
}

export async function renderRecovery(
  input: Frame,
  region: Region,
  plan: Plan,
  factory: Factory,
  repair = false,
): Promise<Frame> {
  const size = plan.sizes[plan.sizes.length - 1];
  let frame: Frame;
  if (plan.geom) {
    const pad = plan.padding || { left: 0, top: 0, right: 0, bottom: 0 },
      x0 = Math.max(0, pad.left),
      y0 = Math.max(0, pad.top),
      x1 = size.width - Math.max(0, pad.right),
      y1 = size.height - Math.max(0, pad.bottom),
      scaled = Math.abs(plan.geom.scaleX - 1) > 1e-4 || Math.abs(plan.geom.scaleY - 1) > 1e-4;
    frame = gatherAffine(input, size.width, size.height, plan.geom, x0, x1, y0, y1, scaled ? 3 : 0);
  } else {
    frame = cropFrame(input, region);
    for (let i = 0; i < plan.sizes.length; i++)
      frame = inverseResize(frame, plan.sizes[i], i < plan.sizes.length - 1 ? 5 : 3);
  }
  const engine = createEngine(await factory(), frame.width, frame.height);
  engine.prepare(new ImageData(frame.data, frame.width, frame.height));
  const result: Frame = engine.render(plan.round);

  // 缺失掩码 = 指定四边缺失 ∪ 采样点落在原始乱图之外的位置；乱图中真实存在的像素一律保留，绝不涂白。
  const pad = plan.padding || { left: 0, top: 0, right: 0, bottom: 0 };
  const fw = frame.width,
    fh = frame.height,
    n = fw * fh;
  if (fw !== size.width || fh !== size.height) return result;
  const mask = blank(frame);
  let missing = 0;
  for (let y = 0; y < fh; y++)
    for (let x = 0; x < fw; x++) {
      let ok = x >= pad.left && x < fw - pad.right && y >= pad.top && y < fh - pad.bottom;
      if (ok && plan.geom) {
        const u = plan.geom.offsetX + (x + 0.5) * plan.geom.scaleX - 0.5,
          v = plan.geom.offsetY + (y + 0.5) * plan.geom.scaleY - 0.5;
        if (u < -1e-4 || u > input.width - 1 + 1e-4 || v < -1e-4 || v > input.height - 1 + 1e-4)
          ok = false;
      }
      const i = y * fw + x;
      if (ok) mask.data[i * 4 + 3] = 255;
      else missing++;
    }
  if (!missing) return result;

  engine.prepare(new ImageData(mask.data, mask.width, mask.height));
  const validity = engine.render(plan.round).data;
  let out: Frame = result;

  // 先把缺失位置的置换散点清空，避免无关颜色干扰；随后按需插值，剩余缺失统一补不透明白色。
  for (let i = 0; i < n; i++) {
    if (validity[i * 4 + 3] !== 255) out.data.fill(0, i * 4, i * 4 + 4);
  }
  if (repair) out = repairMissing(out, validity);
  for (let i = 0; i < n; i++) {
    if (validity[i * 4 + 3] !== 255 && out.data[i * 4 + 3] === 0) {
      out.data[i * 4] = 255;
      out.data[i * 4 + 1] = 255;
      out.data[i * 4 + 2] = 255;
      out.data[i * 4 + 3] = 255;
    }
  }
  return out;
}
/** 仅对缺失掩码插值，最多四层邻域；没有足够邻居仍保留透明。 */
export function repairMissing(frame: Frame, validity: Uint8ClampedArray): Frame {
  const { width: w, height: h } = frame,
    n = w * h;
  const result = { width: w, height: h, data: frame.data.slice() };
  const known = new Uint8Array(n);
  let missing: number[] = [];
  for (let i = 0; i < n; i++) {
    known[i] = validity[i * 4 + 3] === 255 ? 1 : 0;
    if (!known[i]) missing.push(i);
  }
  for (let iteration = 0; iteration < 4 && missing.length; iteration++) {
    const rest: number[] = [],
      filled: number[] = [];
    for (const i of missing) {
      const neighbors = [
        i % w ? i - 1 : -1,
        i % w !== w - 1 ? i + 1 : -1,
        i >= w ? i - w : -1,
        i < n - w ? i + w : -1,
      ].filter((j) => j >= 0 && known[j] && result.data[j * 4 + 3] > 0);
      if (!neighbors.length) {
        rest.push(i);
        continue;
      }
      for (let c = 0; c < 4; c++)
        result.data[i * 4 + c] =
          neighbors.reduce((sum, j) => sum + result.data[j * 4 + c], 0) / neighbors.length;
      filled.push(i);
    }
    for (const i of filled) known[i] = 1;
    if (!filled.length) break;
    missing = rest;
  }
  return result;
}

export const DEFAULT_REFINE_SPAN = 3;
export const TOP_CANDIDATES = 20;
export const DEFAULT_RATIO_RANGE = { start: 0.5, end: 6, step: 0.1 };
export const ratioRadius = (factor: number) => (factor > 1 ? Math.ceil(factor) : 0);
export type RefineOptions = {
  /** 只调四边时固定截图倍率。显式选择 scale 可在 span 为零时只比较尺寸。 */
  mode?: "scale" | "edges" | "ratio" | "comparison";
  /** 用户确认两图方向相同时，以此前真实选中精修基准限定几何搜索轴。 */
  reference?: Plan;
  range?: typeof DEFAULT_RATIO_RANGE;
  adjustEdges?: boolean;
  /** 左上偏移及宽高的局部搜索半径（0–24 像素）。 */
  span?: number;
};

type SampleMap = { src: Int32Array; dst: Int32Array };

/** 检查假定网格能否解释截图中的细节。只逆采样 9 个小块，再按同一几何投回截图；
 * 色差相对局部梯度归一化，避免单凭“越平滑越好”误选更低分辨率。 */
function projectionError(input: Frame, c: Candidate) {
  const g = c.plan.geom;
  if (!g) return 0;
  // 缩小截图时，扩大原图就能拟合所有截图像素，无法用回投误差判断。
  // 限制缺失采样的惩罚，让明显缩小的候选主要按轮廓连贯度竞争。
  if (g.scaleX <= 1 || g.scaleY <= 1)
    return Math.min(0.25, Math.max(0, 1 - Math.sqrt(g.scaleX * g.scaleY)));
  const { width, height } = c.plan.sizes[0];
  const pad = c.plan.padding ?? { left: 0, top: 0, right: 0, bottom: 0 };
  const w = width - pad.left - pad.right,
    h = height - pad.top - pad.bottom;
  const side = Math.min(24, w, h, Math.floor(128 / Math.max(g.scaleX, g.scaleY)));
  if (side < 8) return 0;
  let error = 0,
    variation = 0;
  for (const rx of [0.2, 0.5, 0.8])
    for (const ry of [0.2, 0.5, 0.8]) {
      const ox = g.offsetX + (pad.left + Math.round((w - side) * rx)) * g.scaleX;
      const oy = g.offsetY + (pad.top + Math.round((h - side) * ry)) * g.scaleY;
      const patch = gatherAffine(
        input,
        side,
        side,
        { ...g, offsetX: ox, offsetY: oy },
        0,
        side,
        0,
        side,
        3,
      );
      for (let j = Math.ceil(oy + 2 * g.scaleY); j < oy + (side - 2) * g.scaleY; j++)
        for (let i = Math.ceil(ox + 2 * g.scaleX); i < ox + (side - 2) * g.scaleX; i++) {
          const predicted = sampleFloat(
            patch.data,
            side,
            side,
            (i + 0.5 - ox) / g.scaleX - 0.5,
            (j + 0.5 - oy) / g.scaleY - 0.5,
          );
          const p = (j * input.width + i) * 4;
          for (let k = 0; k < 3; k++) error += Math.abs(input.data[p + k] - predicted[k]);
          variation +=
            (rgbDiff(input.data, p, p + 4) + rgbDiff(input.data, p, p + input.width * 4)) / 2;
        }
    }
  return variation > 0 ? Math.min(1, error / variation) : 0;
}

// 截图覆盖的范围不随原图尺寸改变。优先复核实测间距，再补常用缩放和 Gilbert 递归层级。
function refinementGrids(
  base: Size,
  geometry: Geometry,
  measured: Pick<Geometry, "scaleX" | "scaleY">[],
) {
  const width = base.width * geometry.scaleX;
  const height = base.height * geometry.scaleY;
  const levels = new Map<string, Size & Pick<Geometry, "scaleX" | "scaleY">>();
  function add(scaleX: number, scaleY: number) {
    const w = Math.round(width / scaleX);
    const h = Math.round(height / scaleY);
    if (w < 8 || h < 8 || !valid({ width: w, height: h })) return;
    if (w === base.width && h === base.height) return;
    const key = `${w}x${h}`;
    if (!levels.has(key)) levels.set(key, { width: w, height: h, scaleX, scaleY });
  }
  for (const grid of measured) add(grid.scaleX, grid.scaleY);
  // 缩小的截图丢失了采样点，限制反推原图为截图跨度的两倍以内。
  for (const scale of [
    0.5,
    2 / 3,
    0.75,
    0.8,
    0.9,
    1.1,
    1.2,
    1.25,
    4 / 3,
    1.5,
    1.6,
    1.75,
    2,
    2.5,
    3,
    4,
    5,
    6,
    8,
  ])
    add(scale, scale);
  for (const factor of [
    1.25,
    4 / 3,
    1.5,
    1.75,
    2,
    2.5,
    3,
    4,
    5,
    6,
    8,
    12,
    16,
    24,
    32,
    48,
    64,
    96,
    128,
  ]) {
    const sx = geometry.scaleX / factor;
    const sy = geometry.scaleY / factor;
    if (Math.min(sx, sy) < 1) break;
    add(sx, sy);
  }
  return [...levels.values()];
}

/** 用百分之一倍的整数刻度避免累加误差，宽高始终从选中尺寸一次取整。 */
export function ratioSteps(base: Size, range = DEFAULT_RATIO_RANGE) {
  const steps: (Size & { factor: number })[] = [];
  const { start, end, step } = range;
  if (
    ![start, end, step].every(
      (n) => Number.isFinite(n) && Math.abs(n * 100 - Math.round(n * 100)) < 1e-7,
    ) ||
    start < 0.01 ||
    end < start ||
    step < 0.01
  ) {
    return { steps, error: "起点和步长至少 0.01 倍，终点不能小于起点。最多两位小数。" };
  }
  for (
    let tick = Math.round(start * 100);
    tick <= Math.round(end * 100);
    tick += Math.round(step * 100)
  ) {
    const width = Math.round((base.width * tick) / 100);
    const height = Math.round((base.height * tick) / 100);
    if (width < 2 || height < 2) continue;
    if (!valid({ width, height })) break;
    const last = steps[steps.length - 1];
    if (last?.width === width && last.height === height) continue;
    steps.push({ width, height, factor: tick / 100 });
  }
  return {
    steps,
    error: steps.length ? "" : "没有可用尺寸。单边须为 2–6000 像素，总像素不超过 1000 万。",
  };
}

function scoreRefinementGrid(
  scorer: GeoScorer,
  input: Frame,
  size: Size,
  geom: Geometry,
  round: number,
  tier: "probe" | "c" | "r" | "f",
  keepLevel = false,
) {
  const box = { x: 0, y: 0, width: input.width, height: input.height };
  const { padding, coverage } = sampleBounds(size, box, geom);
  if (!keepLevel && (coverage < 0.4 || coverage > 1)) return;
  const g = makeGeo(geom, box, size.width, size.height);
  if (padding) {
    g.x0 = padding.left;
    g.x1 = size.width - padding.right;
    g.y0 = padding.top;
    g.y1 = size.height - padding.bottom;
  }
  // 缩小截图的相邻采样点共享插值像素，拉开间距后再比较色差。
  const distance =
    Math.min(geom.scaleX, geom.scaleY) < 1 ? Math.min(4, size.width - 1, size.height - 1) : 1;
  const table = scorer.table(size.width, size.height, round, tier, distance);
  const stats =
    geom.scaleX !== 1 ||
    geom.scaleY !== 1 ||
    !Number.isInteger(geom.offsetX) ||
    !Number.isInteger(geom.offsetY)
      ? scorer.scoreBilinear(input, size, g, table)
      : scorer.score(input, size, g, table);
  const minPairs = tier === "probe" ? 16 : tier === "c" ? 50 : 400;
  if (!keepLevel && (stats.pairs < minPairs || !Number.isFinite(stats.ratio))) return;
  return candidate({ sizes: [size], round, geom, ...(padding ? { padding } : {}) }, stats);
}

type EdgeShift = { left: number; top: number; right: number; bottom: number };

function ratioScore(input: Frame, c: Candidate) {
  const g = c.plan.geom;
  // 缩小候选使用相同的跨像素评分，避免偏向最接近 1:1 的一档。
  return rankValue(c) + (g && Math.min(g.scaleX, g.scaleY) < 1 ? 0.25 : projectionError(input, c));
}

/** 每边独立移动。先比较完整范围，较大半径逐级细化到一个像素。 */
function adjustRatioEdges(
  input: Frame,
  scorer: GeoScorer,
  center: Candidate,
  radius: number,
  measured: Pick<Geometry, "scaleX" | "scaleY">[],
) {
  const { geom, round, sizes } = center.plan;
  if (!geom || !radius) return [center];
  const base = sizes[0];
  const initial = { left: 0, top: 0, right: 0, bottom: 0 };
  const grids = [{ scaleX: geom.scaleX, scaleY: geom.scaleY }];
  // 对接近截图实测间距的档位同时检查实测网格，避免把缺边误当成二次缩放。
  for (const grid of measured) {
    const dx = Math.abs(geom.scaleX / grid.scaleX - 1) * base.width;
    const dy = Math.abs(geom.scaleY / grid.scaleY - 1) * base.height;
    if (Math.max(dx, dy) <= 2 * radius && Math.max(dx, dy) > 0.05) grids.push(grid);
  }
  type Trial = { shift: EdgeShift; candidate: Candidate; key: number };
  const trials: Trial[] = [];
  const shortlist = 32;
  const seen = new Set<string>();
  const probe = (shift: EdgeShift) => {
    const { left, top, right, bottom } = shift;
    const key = `${left},${top},${right},${bottom}`;
    if (seen.has(key)) return;
    seen.add(key);
    const width = base.width + right - left;
    const height = base.height + bottom - top;
    if (!valid({ width, height }) || width < 8 || height < 8) return;
    for (const { scaleX, scaleY } of grids) {
      const trial = scoreRefinementGrid(
        scorer,
        input,
        { width, height },
        {
          scaleX,
          scaleY,
          offsetX: geom.offsetX + left * scaleX,
          offsetY: geom.offsetY + top * scaleY,
        },
        round,
        "probe",
      );
      if (!trial) continue;
      const value = rankValue(trial);
      if (trials.length === shortlist && trials[shortlist - 1].key <= value) continue;
      trials.push({ shift, candidate: trial, key: value });
      trials.sort((a, b) => a.key - b.key);
      if (trials.length > shortlist) trials.pop();
    }
  };
  const scan = (origin: EdgeShift, span: number, stride: number) => {
    const axis = (v: number) => {
      const values = [v];
      for (let d = stride; d <= span; d += stride) {
        if (v - d >= -radius) values.push(v - d);
        if (v + d <= radius) values.push(v + d);
      }
      if (span === radius && span % stride) values.push(-radius, radius);
      return values;
    };
    const xs = axis(origin.left),
      ys = axis(origin.top),
      endsX = axis(origin.right),
      endsY = axis(origin.bottom);
    for (const left of xs)
      for (const right of endsX)
        for (const top of ys) for (const bottom of endsY) probe({ left, top, right, bottom });
  };
  let stride = Math.ceil(radius / 4);
  scan(initial, radius, stride);
  while (stride > 1) {
    stride = Math.ceil(stride / 2);
    scan(initial, stride, stride);
    for (const { shift } of trials.slice(0, 6)) scan(shift, stride, stride);
  }
  const rescore = (list: Candidate[], tier: "c" | "r" | "f", count: number) => {
    const checked: Candidate[] = [];
    for (const c of list) {
      if (!c.plan.geom) continue;
      const result = scoreRefinementGrid(scorer, input, c.plan.sizes[0], c.plan.geom, round, tier);
      if (result) checked.push(result);
    }
    return checked.sort((a, b) => rankValue(a) - rankValue(b)).slice(0, count);
  };
  // 任一档都可能贡献整个前 20。中心位置单独保留，避免同一几何占用两个名额。
  const rough = rescore(
    trials.map((t) => t.candidate),
    "c",
    26,
  );
  const finalists = rescore(rough, "r", rough.length);
  // 最终排序还包含回投惩罚，不能只按未加惩罚的分数提前截取前 20。
  return [center, ...rescore(finalists, "f", finalists.length)];
}

function ratioIdentity(c: Candidate) {
  const g = c.plan.geom;
  // 按实际还原参数去重，名义倍率不参与。同尺寸的不同偏移仍是不同候选。
  return [
    id(c.plan.sizes[0]),
    c.plan.round,
    g?.offsetX.toFixed(6),
    g?.offsetY.toFixed(6),
    g?.scaleX.toFixed(8),
    g?.scaleY.toFixed(8),
  ].join(",");
}

/** 只缓存全局前 20 和各档第一名，切换胶片视图时复用同一批预览。 */
function ratioRanking(input: Frame) {
  const top: { c: Candidate; cost: number; key: string }[] = [];
  const levels: Candidate[] = [];
  function add(factor: number, candidates: Candidate[]) {
    let winner = candidates[0];
    let best = Infinity;
    for (const c of candidates) {
      c.dimensionFactor = factor;
      const limit = top.length < TOP_CANDIDATES ? Infinity : top[top.length - 1].cost;
      // 投影惩罚非负，已不可能进入两份名单的候选无需再做反向投影。
      if (rankValue(c) >= Math.max(best, limit)) continue;
      const cost = ratioScore(input, c);
      if (!Number.isFinite(cost)) continue;
      c.rankingScore = cost;
      if (cost < best) {
        best = cost;
        winner = c;
      }
      if (cost >= limit) continue;
      const key = ratioIdentity(c);
      const duplicate = top.findIndex((item) => item.key === key);
      if (duplicate >= 0) {
        if (top[duplicate].cost <= cost) continue;
        top.splice(duplicate, 1);
      }
      top.push({ c, cost, key });
      top.sort((a, b) => a.cost - b.cost);
      if (top.length > TOP_CANDIDATES) top.pop();
    }
    winner.levelBest = true;
    levels.push(winner);
    return winner;
  }
  function results() {
    if (!top.length) return levels;
    const ranked = top.map(({ c }, i) => {
      c.globalRank = i + 1;
      c.preferred = i === 0;
      return c;
    });
    return [...ranked, ...levels.filter((c) => !c.globalRank)];
  }
  return { add, results };
}

function refineGridLevels(
  input: Frame,
  base: Size,
  geometry: Geometry,
  round: number,
  span: number,
  grids: { scaleX: number; scaleY: number }[],
  local: Candidate[],
  progress: Progress,
) {
  const scorer = new GeoScorer();
  const compare = (size: Size, geom: Geometry, tier: "c" | "r" | "f") =>
    scoreRefinementGrid(scorer, input, size, geom, round, tier);
  const alternatives: Candidate[] = [];
  const radius = Math.min(2, span);
  const levels = refinementGrids(base, geometry, grids);
  for (const [index, grid] of levels.entries()) {
    const { width: w, height: h } = grid;
    progress(
      "复核截图倍率",
      60 + (38 * index) / levels.length,
      `尺寸 ${id(grid)} · ${index + 1}/${levels.length}`,
    );
    const coarse: Candidate[] = [];
    const rounding = Math.min(1, span);
    let center: Candidate | undefined;
    for (let dw = -rounding; dw <= rounding; dw++)
      for (let dh = -rounding; dh <= rounding; dh++) {
        const width = w + dw,
          height = h + dh;
        if (width < 8 || height < 8 || !valid({ width, height })) continue;
        const scaleX = Math.round(width * grid.scaleX) / width,
          scaleY = Math.round(height * grid.scaleY) / height;
        for (let dx = -radius; dx <= radius; dx++)
          for (let dy = -radius; dy <= radius; dy++) {
            const geom = {
              scaleX,
              scaleY,
              offsetX: geometry.offsetX + dx,
              offsetY: geometry.offsetY + dy,
            };
            const c = compare({ width, height }, geom, "c");
            if (c) coarse.push(c);
            if (!dw && !dh && !dx && !dy) center = c;
          }
      }
    let best: Candidate | undefined;
    const finalists = coarse.sort((a, b) => rankValue(a) - rankValue(b)).slice(0, 5);
    if (center && !finalists.includes(center)) finalists.push(center);
    for (const c of finalists) {
      if (!c.plan.geom) continue;
      const check = compare(c.plan.sizes[0], c.plan.geom, "r");
      if (check && (!best || rankValue(check) < rankValue(best))) best = check;
    }
    if (!best?.plan.geom || best.ratio >= 1) continue;
    const checked = compare(best.plan.sizes[0], best.plan.geom, "f");
    if (checked && checked.ratio < 0.95 && checked.baseline - checked.score > 0.5)
      alternatives.push(checked);
  }
  if (!alternatives.length && geometry.scaleX <= 1 && geometry.scaleY <= 1) return local;
  // 跨尺寸比较统一使用曲线非连续邻接点，避免直接比较不同抽样方式下的色差。
  const rescored: Candidate[] = [];
  for (const c of local.slice(0, 6)) {
    if (!c.plan.geom) continue;
    const checked = compare(c.plan.sizes[0], c.plan.geom, "f");
    if (checked) rescored.push(checked);
  }
  if (!rescored.length && !alternatives.length) return local;
  const top = ranked([...rescored, ...alternatives], true)
    .map((c) => ({ c, key: rankValue(c) + projectionError(input, c) }))
    .sort((a, b) => a.key - b.key);
  return [...top.map(({ c }) => c), ...local.slice(6)].slice(0, 30);
}

type ComparisonGrid = {
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
};

function comparisonGrid(plan: Plan, region: Region): ComparisonGrid | null {
  const size = plan.sizes[plan.sizes.length - 1];
  if (!size || !valid(size)) return null;
  const g = plan.geom ?? {
    scaleX: region.width / size.width,
    scaleY: region.height / size.height,
    offsetX: region.x,
    offsetY: region.y,
  };
  if (
    !Object.values(g).every(Number.isFinite) ||
    g.scaleX <= 0 ||
    g.scaleY <= 0 ||
    !Number.isSafeInteger(plan.round)
  )
    return null;
  return {
    ...size,
    left: g.offsetX,
    top: g.offsetY,
    right: g.offsetX + size.width * g.scaleX,
    bottom: g.offsetY + size.height * g.scaleY,
  };
}

/** 两个已知候选定义的是几何变化轴，而不是真实原图尺寸。双向取样，既插值也外推。 */
export function comparisonAxis(base: Plan, reference: Plan, region: Region) {
  if (base.round !== reference.round)
    return { error: "两个候选的正反方向或轮次不同，不能按该对比轴精修" } as const;
  const current = comparisonGrid(base, region);
  const previous = comparisonGrid(reference, region);
  if (!current || !previous) return { error: "两个候选的几何参数不完整或无效" } as const;
  const keys = ["width", "height", "left", "top", "right", "bottom"] as const;
  const deltas = keys.map((key) => current[key] - previous[key]);
  const sx = (current.right - current.left) / current.width;
  const sy = (current.bottom - current.top) / current.height;
  // 源截图边界差换算成当前候选像素单位，与整数宽高差统一归一化。
  const units = [1, 1, sx, sy, sx, sy];
  const length = Math.max(...deltas.map((value, index) => Math.abs(value / units[index])));
  if (!Number.isFinite(length) || length < 1e-6)
    return { error: "两个候选的几何参数相同，无法得到变化方向" } as const;
  return { error: "", current, deltas: deltas.map((value) => value / length) } as const;
}

export function comparisonTrials(base: Plan, reference: Plan, region: Region, radius: number) {
  const axis = comparisonAxis(base, reference, region);
  if (axis.error) throw new Error(axis.error);
  if (!("current" in axis)) throw new Error("对比几何无效");
  if (!Number.isFinite(radius)) throw new Error("精修范围无效");
  const span = Math.max(1, Math.min(24, Math.round(radius)));
  const { current, deltas } = axis;
  const trials: { size: Size; geom: Geometry; offset: number }[] = [];
  const seen = new Set<string>();
  for (let offset = -span; offset <= span; offset++) {
    const width = Math.round(current.width + deltas[0] * offset);
    const height = Math.round(current.height + deltas[1] * offset);
    if (!valid({ width, height })) continue;
    const left = current.left + deltas[2] * offset;
    const top = current.top + deltas[3] * offset;
    const right = current.right + deltas[4] * offset;
    const bottom = current.bottom + deltas[5] * offset;
    const geom = {
      scaleX: (right - left) / width,
      scaleY: (bottom - top) / height,
      offsetX: left,
      offsetY: top,
    };
    if (geom.scaleX <= 0 || geom.scaleY <= 0 || !Object.values(geom).every(Number.isFinite))
      continue;
    const key = [width, height, ...Object.values(geom).map((n) => n.toFixed(8))].join(",");
    if (seen.has(key)) continue;
    seen.add(key);
    trials.push({ size: { width, height }, geom, offset });
  }
  return trials;
}

async function refineComparisonAxis(
  input: Frame,
  region: Region,
  base: Plan,
  reference: Plan,
  span: number,
  progress: Progress,
) {
  const trials = comparisonTrials(base, reference, region, span);
  const scorer = new GeoScorer();
  const results: Candidate[] = [];
  for (const [i, { size, geom }] of trials.entries()) {
    const c = scoreRefinementGrid(scorer, input, size, geom, base.round, "f");
    if (c) {
      c.rankingScore = ratioScore(input, c);
      if (Number.isFinite(c.rankingScore)) results.push(c);
    }
    progress(
      "沿对比方向精修",
      (100 * (i + 1)) / trials.length,
      `根据两候选的几何差双向检查 ${i + 1}/${trials.length}`,
    );
    if (i % 4 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  if (!results.length) throw new Error("对比方向没有满足色差及覆盖率约束的候选，请改用普通精修");
  return results.sort((a, b) => candidateRankingScore(a) - candidateRankingScore(b)).slice(0, 30);
}

/**
 * 针对选中方向做局部定向精修：
 * 1. 锁定当前候选已确认的置换轮次，不再搜索其他轮次；
 * 2. 回到原始乱图 input，微调原点与宽高，倍率优先时额外比较不同采样间距；
 * 3. 只从乱图取真实存在的像素逆置换；
 *    只有伸出乱图边界、取不到像素的位置才在渲染时补白，绝不涂白已有像素。
 */
export async function refineCandidate(
  input: Frame,
  region: Region,
  base: Plan,
  opts: RefineOptions = {},
  progress: Progress = () => {},
): Promise<Candidate[]> {
  const lastSize = base.sizes[base.sizes.length - 1];
  if (!lastSize || !valid(lastSize) || !valid(input)) throw new Error("候选尺寸无效或超过限制");
  const Wb = lastSize.width,
    Hb = lastSize.height,
    round = base.round,
    span = Math.max(0, Math.min(24, Math.round(opts.span ?? DEFAULT_REFINE_SPAN))),
    searchScales = opts.mode === "scale" || (opts.mode === undefined && span > 0),
    localEnd = searchScales ? 60 : 99,
    initialX = base.geom?.scaleX ?? region.width / Wb,
    initialY = base.geom?.scaleY ?? region.height / Hb,
    originX = base.geom ? base.geom.offsetX : region.x,
    originY = base.geom ? base.geom.offsetY : region.y,
    // 关闭边缘微调时保留选中候选的亚像素偏移。
    oxBase = span ? Math.round(originX) : originX,
    oyBase = span ? Math.round(originY) : originY;

  if (opts.mode === "comparison") {
    if (!opts.reference || !span) throw new Error("需要可比较的已选精修基准及有效范围");
    return refineComparisonAxis(input, region, base, opts.reference, span, progress);
  }

  if (opts.mode === "ratio") {
    const { steps, error } = ratioSteps(lastSize, opts.range);
    if (error) throw new Error(error);
    const scorer = new GeoScorer();
    const ranking = ratioRanking(input);
    const measured = [{ scaleX: 1, scaleY: 1 }];
    if (opts.adjustEdges !== false && steps.some((s) => s.factor > 1)) {
      for (const { x, y } of enlargementGrids(cropFrame(input, region))) {
        measured.push({ scaleX: x.scale, scaleY: y.scale });
      }
    }
    // 例如 5.1 × 100 的浮点结果略小于 510，不能因此把原尺寸误判成缩小截图。
    const extent = (n: number) => (Math.abs(n - Math.round(n)) < 1e-7 ? Math.round(n) : n);
    const extentX = extent(initialX * Wb);
    const extentY = extent(initialY * Hb);
    for (const [i, { width, height, factor }] of steps.entries()) {
      // 固定原截图覆盖范围。用取整后的实际尺寸反算采样间距，不对上档结果连续插值。
      const geom = {
        scaleX: extentX / width,
        scaleY: extentY / height,
        offsetX: originX,
        offsetY: originY,
      };
      const center = scoreRefinementGrid(scorer, input, { width, height }, geom, round, "f", true);
      if (!center) continue;
      const radius = opts.adjustEdges === false ? 0 : ratioRadius(factor);
      const c = ranking.add(factor, adjustRatioEdges(input, scorer, center, radius, measured));
      progress(
        "等比递增",
        (100 * (i + 1)) / steps.length,
        `${i + 1}/${steps.length} · ${factor}× · ${id(c.plan.sizes[0])} · 四边 ±${radius}px`,
      );
    }
    return ranking.results();
  }

  // 首批尺寸可能本身有误，尤其是手填尺寸。锁定轮次，但从输入图复核附近的放大倍率。
  let scaleX = initialX,
    scaleY = initialY,
    measured = false;
  const grids = [{ scaleX: 1, scaleY: 1 }];
  if (searchScales) {
    let best = 0.03;
    for (const { x, y } of enlargementGrids(cropFrame(input, region))) {
      grids.push({ scaleX: x.scale, scaleY: y.scale });
      if (initialX <= 1 || initialY <= 1) continue;
      const distance = Math.max(Math.abs(x.scale / initialX - 1), Math.abs(y.scale / initialY - 1));
      if (distance >= best) continue;
      best = distance;
      scaleX = x.scale;
      scaleY = y.scale;
      measured = true;
    }
  }

  const iw = input.width,
    ih = input.height,
    u32 = new Uint32Array(input.data.buffer, input.data.byteOffset, input.data.byteLength >>> 2),
    posCache = new Map<string, Int32Array>(),
    mapCache = new Map<string, SampleMap>(),
    colBuf = new Int32Array(8192),
    rowBuf = new Int32Array(8192);

  // 抽样像素在源窗口中的位置：src 存逆置换来源位置，dst 存未置换对应位置（编码 sy<<16|sx），用于公平 baseline
  const getMap = (w: number, h: number, K: number): SampleMap => {
    const key = `${w}x${h}:${K}:${round}`;
    const hit = mapCache.get(key);
    if (hit) return hit;
    const pKey = `${w}x${h}:${K}`,
      n = w * h,
      L = Math.round(golden * n);
    let pos = posCache.get(pKey);
    if (!pos) {
      let seed = (w * 73856093) ^ (h * 19349663) ^ (K * 2654435761);
      const rng = () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      pos = new Int32Array(K * 4);
      for (let i = 0; i < K; i++) {
        const x = Math.floor(rng() * (w - 1)),
          y = Math.floor(rng() * (h - 1)),
          ax = rng() < 0.5;
        pos[i * 4] = x;
        pos[i * 4 + 1] = y;
        pos[i * 4 + 2] = x + (ax ? 1 : 0);
        pos[i * 4 + 3] = y + (ax ? 0 : 1);
      }
      posCache.set(pKey, pos);
    }
    const src = new Int32Array(K * 2),
      dst = new Int32Array(K * 2);
    for (let i = 0; i < K; i++) {
      const ax = pos[i * 4],
        ay = pos[i * 4 + 1],
        bx = pos[i * 4 + 2],
        by = pos[i * 4 + 3],
        a = gilbertXy2d(ax, ay, w, h),
        b = gilbertXy2d(bx, by, w, h),
        pa = gilbertD2xy(mod(a - round * L, n), w, h),
        pb = gilbertD2xy(mod(b - round * L, n), w, h);
      src[i * 2] = (pa.y << 16) | pa.x;
      src[i * 2 + 1] = (pb.y << 16) | pb.x;
      dst[i * 2] = (ay << 16) | ax;
      dst[i * 2 + 1] = (by << 16) | bx;
    }
    const entry = { src, dst };
    mapCache.set(key, entry);
    return entry;
  };

  type EvalRes = {
    key: number;
    score: number;
    baseline: number;
    ratio: number;
    coverage: number;
    pairs: number;
    W: number;
    H: number;
    u0: number;
    v0: number;
  };

  let colStart = Number.NaN,
    rowStart = Number.NaN,
    colScale = Number.NaN,
    rowScale = Number.NaN;
  const prepCols = (ox: number, sx: number) => {
    colBuf.fill(-1);
    for (let x = 0; x < MAX_SIDE && x < 8192; x++) {
      const u = ox + (x + 0.5) * sx - 0.5;
      if (u > iw - 1 + 1e-4) break;
      if (u >= -1e-4) colBuf[x] = Math.round(u);
    }
    colStart = ox;
    colScale = sx;
  };
  const prepRows = (oy: number, sy: number) => {
    rowBuf.fill(-1);
    for (let y = 0; y < MAX_SIDE && y < 8192; y++) {
      const v = oy + (y + 0.5) * sy - 0.5;
      if (v > ih - 1 + 1e-4) break;
      if (v >= -1e-4) rowBuf[y] = Math.round(v);
    }
    rowStart = oy;
    rowScale = sy;
  };

  const evalDim = (
    ox: number,
    oy: number,
    W: number,
    H: number,
    K: number,
    full: boolean,
    sx = scaleX,
    sy = scaleY,
  ): EvalRes | null => {
    if (
      W < 8 ||
      H < 8 ||
      W > MAX_SIDE ||
      H > MAX_SIDE ||
      W * H > MAX_PIXELS ||
      W > 8192 ||
      H > 8192
    )
      return null;
    if (colStart !== ox || colScale !== sx) prepCols(ox, sx);
    if (rowStart !== oy || rowScale !== sy) prepRows(oy, sy);
    const entry = getMap(W, H, K),
      src = entry.src;
    let sSum = 0,
      pairs = 0;
    for (let i = 0; i < src.length; i += 2) {
      const sa = src[i],
        sb = src[i + 1],
        xa = colBuf[sa & 65535],
        ya = rowBuf[sa >>> 16],
        xb = colBuf[sb & 65535],
        yb = rowBuf[sb >>> 16];
      if (xa < 0 || ya < 0 || xb < 0 || yb < 0) continue;
      const ca = u32[ya * iw + xa],
        cb = u32[yb * iw + xb];
      sSum +=
        Math.abs((ca & 255) - (cb & 255)) +
        Math.abs(((ca >>> 8) & 255) - ((cb >>> 8) & 255)) +
        Math.abs(((ca >>> 16) & 255) - ((cb >>> 16) & 255));
      pairs++;
    }
    if (pairs < K * 0.25) return null;
    const score = sSum / pairs,
      coverage = pairs / K;
    if (!full)
      return {
        key: score * (1 + (1 - coverage) * 1.5),
        score,
        baseline: 0,
        ratio: score / 80,
        coverage,
        pairs,
        W,
        H,
        u0: ox,
        v0: oy,
      };
    const dst = entry.dst;
    let bSum = 0,
      bCnt = 0;
    for (let i = 0; i < dst.length; i += 2) {
      const da = dst[i],
        db = dst[i + 1],
        xa = colBuf[da & 65535],
        ya = rowBuf[da >>> 16],
        xb = colBuf[db & 65535],
        yb = rowBuf[db >>> 16];
      if (xa < 0 || ya < 0 || xb < 0 || yb < 0) continue;
      const ca = u32[ya * iw + xa],
        cb = u32[yb * iw + xb];
      bSum +=
        Math.abs((ca & 255) - (cb & 255)) +
        Math.abs(((ca >>> 8) & 255) - ((cb >>> 8) & 255)) +
        Math.abs(((ca >>> 16) & 255) - ((cb >>> 16) & 255));
      bCnt++;
    }
    const baseline = bCnt ? bSum / bCnt : 0,
      ratio = baseline > 0.5 ? score / baseline : 99;
    return {
      key: ratio + (1 - coverage) * 1.5,
      score,
      baseline,
      ratio,
      coverage,
      pairs,
      W,
      H,
      u0: ox,
      v0: oy,
    };
  };

  type PoolItem = { key: number; st: [number, number, number, number] };
  const TOP_KEEP = 20000,
    FLUSH_AT = 60000,
    pool: PoolItem[] = [];
  let worstKey = Number.POSITIVE_INFINITY,
    checked = 0;
  const spanR = span,
    sideCount = spanR * 2 + 1,
    totalEst = sideCount ** 4;
  const flushPool = () => {
    if (pool.length < FLUSH_AT) return;
    pool.sort((a, b) => a.key - b.key);
    pool.length = TOP_KEEP;
    worstKey = pool[pool.length - 1].key;
  };

  progress("四边像素遍历", 1, `锁定轮次 ${round} · 从原始乱图对四边 ±${span}px 逐像素全遍历`);
  for (let ox = oxBase - spanR; ox <= oxBase + spanR; ox++) {
    for (let oy = oyBase - spanR; oy <= oyBase + spanR; oy++) {
      for (let W = Wb - spanR; W <= Wb + spanR; W++) {
        if (W < 8) continue;
        for (let H = Hb - spanR; H <= Hb + spanR; H++) {
          if (H < 8) continue;
          checked++;
          if (W * H > MAX_PIXELS) continue;
          const r = evalDim(ox, oy, W, H, 256, false);
          if (r && r.key < worstKey) {
            pool.push({ key: r.key, st: [ox, oy, W, H] });
            flushPool();
          }
        }
      }
    }
    flushPool();
    progress(
      "四边像素遍历",
      1 + ((localEnd * 0.75 - 1) * checked) / totalEst,
      `锁定轮次 ${round} · 四边 ±${span}px 全遍历：已检查 ${checked} 组`,
    );
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  pool.sort((a, b) => a.key - b.key);

  // 终评：用 2000 对抽样计算真实 ratio / baseline，并保证包含基准几何
  const chosen: [number, number, number, number][] = [],
    seen = new Set<string>();
  for (const item of pool) {
    const k = item.st.join(",");
    if (seen.has(k)) continue;
    seen.add(k);
    chosen.push(item.st);
    if (chosen.length >= 1200) break;
  }
  const baseKey = `${oxBase},${oyBase},${Wb},${Hb}`;
  if (!seen.has(baseKey)) chosen.push([oxBase, oyBase, Wb, Hb]);

  // 首轮按整数宽高放大的候选，精修改变原图宽高后要重新对齐到放大网格。
  // 保留任意仿射缩放的相位，不把它强制吸附到整数尺寸。
  const adjustedScale = (scale: number, before: number, after: number) =>
    searchScales &&
    scale > 1 &&
    (measured || Math.abs(scale * before - Math.round(scale * before)) < 1e-6)
      ? Math.round(scale * after) / after
      : scale;
  const scored: Candidate[] = [];
  for (let i = 0; i < chosen.length; i++) {
    const [ox, oy, W, H] = chosen[i],
      sx = adjustedScale(scaleX, Wb, W),
      sy = adjustedScale(scaleY, Hb, H),
      r = evalDim(ox, oy, W, H, 2000, true, sx, sy);
    if (r && Number.isFinite(r.ratio)) {
      const geom = { scaleX: sx, scaleY: sy, offsetX: r.u0, offsetY: r.v0 };
      const { padding, coverage } = sampleBounds(
        { width: W, height: H },
        { x: 0, y: 0, width: iw, height: ih },
        geom,
      );
      scored.push(
        candidate(
          {
            sizes: [{ width: r.W, height: r.H }],
            round,
            geom,
            ...(coverage < 1 ? { padding } : {}),
          },
          {
            score: r.score,
            baseline: r.baseline,
            ratio: r.ratio,
            coverage,
            pairs: r.pairs,
          },
        ),
      );
    }
    if (i % 60 === 0 || i + 1 === chosen.length)
      progress(
        "四边候选终评",
        localEnd * (0.75 + (0.25 * (i + 1)) / chosen.length),
        `已用确认轮次 ${round} 终评 ${i + 1}/${chosen.length} 组`,
      );
  }
  const local = scored.sort((a, b) => rankValue(a) - rankValue(b)).slice(0, 30);
  const ordered = searchScales
    ? refineGridLevels(
        input,
        lastSize,
        {
          scaleX: initialX,
          scaleY: initialY,
          offsetX: oxBase,
          offsetY: oyBase,
        },
        round,
        span,
        grids,
        local,
        progress,
      )
    : local;
  if (!ordered.length) {
    progress("定向精修完成", 100, "未找到有效精修几何，保留原候选");
    return [candidate(base, { score: 0, baseline: 0, ratio: Infinity, coverage: 0, pairs: 0 })];
  }
  const bestLikely = markLikely(ordered, 0.4, 2)[0];
  progress("定向精修完成", 100, `锁定轮次 ${round}，共 ${ordered.length} 项候选`);
  return ordered.map((c, index) => ({
    ...c,
    likely: index === 0 && !!bestLikely?.likely && bestLikely.plan === c.plan,
  }));
}

/** 面积平均降采样生成缩略图，避免抽样走样，保证候选小图能看清轮廓。 */
export function makeThumbnail(frame: Frame, maxSide = 256): Frame {
  const scale = Math.min(1, maxSide / Math.max(frame.width, frame.height)),
    tw = Math.max(1, Math.round(frame.width * scale)),
    th = Math.max(1, Math.round(frame.height * scale));
  if (tw === frame.width && th === frame.height)
    return { width: tw, height: th, data: frame.data.slice() };
  const out = new Uint8ClampedArray(tw * th * 4),
    sx = frame.width / tw,
    sy = frame.height / th,
    src = frame.data;
  for (let ty = 0; ty < th; ty++) {
    const y0 = Math.floor(ty * sy),
      y1 = Math.min(frame.height, Math.max(y0 + 1, Math.ceil((ty + 1) * sy)));
    for (let tx = 0; tx < tw; tx++) {
      const x0 = Math.floor(tx * sx),
        x1 = Math.min(frame.width, Math.max(x0 + 1, Math.ceil((tx + 1) * sx)));
      let r = 0,
        g = 0,
        b = 0,
        a = 0,
        count = 0;
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const p = (y * frame.width + x) * 4;
          r += src[p];
          g += src[p + 1];
          b += src[p + 2];
          a += src[p + 3];
          count++;
        }
      const o = (ty * tw + tx) * 4;
      out[o] = Math.round(r / count);
      out[o + 1] = Math.round(g / count);
      out[o + 2] = Math.round(b / count);
      out[o + 3] = Math.round(a / count);
    }
  }
  return { width: tw, height: th, data: out };
}
