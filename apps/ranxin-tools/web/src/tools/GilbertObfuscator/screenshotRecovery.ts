import { gilbertD2xy, gilbertXy2d } from "./composables/useGilbert";
import { createEngine } from "./engine";

export type Size = { width: number; height: number };
export type Frame = Size & { data: Uint8ClampedArray<ArrayBuffer> };
export type Region = Size & { x: number; y: number };
export type Padding = { left: number; top: number; right: number; bottom: number };
export type RecoveryOptions = {
  mode: "spectrum" | "crop";
  region: Region;
  target?: Size;
  maxPadding?: number;
  padding?: Padding;
  rounds: number;
};
export type Plan = { sizes: Size[]; padding?: Padding; round: number };
export type Candidate = {
  plan: Plan;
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
const same = (a: Size, b: Size) => a.width === b.width && a.height === b.height;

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
  if (region.x === 0 && region.y === 0 && same(region, frame)) return frame;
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
    if (!sizes.some((a) => same(a, s))) {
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
  if (same(frame, size)) return frame;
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

type Pair = {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  cx: number;
  cy: number;
  dx: number;
  dy: number;
};
function samplePairs(size: Size, round: number, limit: number) {
  const { width: w, height: h } = size,
    n = w * h,
    L = Math.round(golden * n);
  let seed = 987654321;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pairs: Pair[] = [];
  for (let i = 0; i < limit; i++) {
    const x = Math.floor(rng() * (w - 1)),
      y = Math.floor(rng() * (h - 1)),
      axis = rng() < 0.5;
    const xx = x + (axis ? 1 : 0),
      yy = y + (axis ? 0 : 1),
      a = gilbertXy2d(x, y, w, h),
      b = gilbertXy2d(xx, yy, w, h);
    const gap = Math.abs(a - b);
    if (gap <= 1 || gap === n - 1) continue;
    const c = gilbertD2xy(mod(a - round * L, n), w, h),
      d = gilbertD2xy(mod(b - round * L, n), w, h);
    pairs.push({ ax: x, ay: y, bx: xx, by: yy, cx: c.x, cy: c.y, dx: d.x, dy: d.y });
  }
  return pairs;
}
function sparseScore(frame: Frame, size: Size, pairs: Pair[], padding?: Padding) {
  let baseline = 0,
    score = 0,
    bc = 0,
    count = 0;
  function pixel(x: number, y: number) {
    if (padding) {
      x -= padding.left;
      y -= padding.top;
      if (x < 0 || y < 0 || x >= frame.width || y >= frame.height) return -1;
    } else {
      x = Math.min(frame.width - 1, Math.floor(((x + 0.5) * frame.width) / size.width));
      y = Math.min(frame.height - 1, Math.floor(((y + 0.5) * frame.height) / size.height));
    }
    return (y * frame.width + x) * 4;
  }
  for (const p of pairs) {
    const a = pixel(p.ax, p.ay),
      b = pixel(p.bx, p.by),
      c = pixel(p.cx, p.cy),
      d = pixel(p.dx, p.dy);
    if (a >= 0 && b >= 0) {
      baseline += rgbDiff(frame.data, a, b);
      bc++;
    }
    if (c >= 0 && d >= 0) {
      score += rgbDiff(frame.data, c, d);
      count++;
    }
  }
  baseline = bc ? baseline / bc : 0;
  score = count ? score / count : Number.POSITIVE_INFINITY;
  return {
    baseline,
    score,
    ratio: baseline > 0 ? score / baseline : Number.POSITIVE_INFINITY,
    pairs: count,
  };
}
function rounds(limit: number) {
  const out: number[] = [];
  for (let i = 1; i <= Math.max(1, Math.min(50, Math.floor(limit) || 1)); i++) out.push(-i, i);
  return out;
}
function candidate(plan: Plan, stats: ReturnType<typeof sparseScore>, coverage = 1): Candidate {
  return { plan, ...stats, coverage, likely: false };
}
function ranked(candidates: Candidate[]) {
  const distinct = new Map<string, Candidate>();
  for (const c of candidates) {
    if (!Number.isFinite(c.ratio)) continue;
    const s = c.plan.sizes[c.plan.sizes.length - 1];
    if (!s) continue;
    // 同一几何与轮次的多条逆缩放链只保留最佳一种。
    const key = `${id(s)}:${c.plan.round}:${JSON.stringify(c.plan.padding || null)}`;
    const prior = distinct.get(key);
    if (!prior || prior.ratio > c.ratio) distinct.set(key, c);
  }
  return [...distinct.values()].sort(
    (a, b) => a.ratio + (1 - a.coverage) * 0.3 - (b.ratio + (1 - b.coverage) * 0.3),
  );
}
export function markLikely(candidates: Candidate[]): Candidate[] {
  const ordered = ranked(candidates)
    .slice(0, 6)
    .map((c) => ({ ...c, likely: false }));
  const best = ordered[0],
    runner = ordered[1];
  if (
    best &&
    best.ratio <= SCREENSHOT_RATIO &&
    best.baseline - best.score >= 6 &&
    best.baseline >= 8 &&
    best.coverage >= 0.8 &&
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
          sparseScore(frame, s, samplePairs(s, round, 1900)),
        ),
      );
    }
  }
  tick(1, `已检查 ${out.length}/${total} 组`);
  return ranked(out);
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
    update(0, same(frame, size) ? "沿用当前尺寸" : "开始逆采样");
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
          },
        ),
      );
    }
  }
  tick(1, `尺寸 ${sizeIndex}/${shapes.size} · 已评分 ${results.length} 组`);
  return results;
}
function paddingOptions(frame: Frame, opts: RecoveryOptions) {
  const out: { size: Size; padding: Padding }[] = [];
  if (opts.padding) {
    const p = opts.padding;
    if (Object.values(p).some((v) => !Number.isInteger(v) || v < 0 || v > 256))
      throw new Error("补边值须为 0–256 像素");
    const size = { width: frame.width + p.left + p.right, height: frame.height + p.top + p.bottom };
    if (!valid(size)) throw new Error("补边后尺寸无效");
    return [{ size, padding: p }];
  }
  const max = Math.max(0, Math.min(16, Math.floor(opts.maxPadding ?? 6)));
  const minW = opts.target ? opts.target.width - frame.width : 0,
    maxW = opts.target ? minW : max;
  const minH = opts.target ? opts.target.height - frame.height : 0,
    maxH = opts.target ? minH : max;
  if (
    minW < 0 ||
    minH < 0 ||
    maxW > 16 ||
    maxH > 16 ||
    !Number.isInteger(minW) ||
    !Number.isInteger(minH)
  )
    throw new Error("自动分配最多补 16 像素；更大缺边请填写四边值");
  for (let w = minW; w <= maxW; w++)
    for (let h = minH; h <= maxH; h++) {
      const size = { width: frame.width + w, height: frame.height + h };
      if (!valid(size)) continue;
      for (let left = 0; left <= w; left++)
        for (let top = 0; top <= h; top++)
          out.push({ size, padding: { left, top, right: w - left, bottom: h - top } });
    }
  return out;
}
function searchCrop(frame: Frame, opts: RecoveryOptions, progress: Progress) {
  progress("准备缺边候选", 3);
  const grouped = new Map<string, { size: Size; list: Padding[] }>();
  for (const { size, padding } of paddingOptions(frame, opts)) {
    const key = id(size),
      item = grouped.get(key) || { size, list: [] };
    item.list.push(padding);
    grouped.set(key, item);
  }
  const out: Candidate[] = [];
  const roughRounds = rounds(Math.min(opts.rounds, 3));
  const total =
    Array.from(grouped.values()).reduce((sum, item) => sum + item.list.length, 0) *
    roughRounds.length;
  let sizeIndex = 0;
  for (const { size, list } of grouped.values()) {
    sizeIndex++;
    const coverage = (frame.width * frame.height) / (size.width * size.height);
    for (const round of roughRounds) {
      const pairs = samplePairs(size, round, 1200);
      for (const p of list) {
        if (out.length % 8 === 0)
          progress(
            "筛选缺边位置",
            5 + (70 * out.length) / total,
            `尺寸 ${sizeIndex}/${grouped.size} · ${id(size)} · 已检查 ${out.length}/${total} 组`,
          );
        out.push(
          candidate(
            { sizes: [size], padding: p, round },
            sparseScore(frame, size, pairs, p),
            coverage,
          ),
        );
      }
    }
  }
  const fine: Candidate[] = [];
  const shortlist = ranked(out).slice(0, 30);
  const exactRounds = rounds(opts.rounds);
  const fineTotal = shortlist.length * exactRounds.length;
  for (const c of shortlist) {
    const size = c.plan.sizes[0],
      p = c.plan.padding;
    for (const round of exactRounds) {
      progress(
        "精评缺边候选",
        75 + (23 * fine.length) / fineTotal,
        `${id(size)} · 已评分 ${fine.length}/${fineTotal} 组`,
      );
      fine.push(
        candidate(
          { ...c.plan, round },
          sparseScore(frame, size, samplePairs(size, round, 10000), p),
          c.coverage,
        ),
      );
    }
  }
  const best = markLikely(fine);
  progress("候选排序完成", 100, `已检查 ${out.length} 组，精评 ${fine.length} 组`);
  return best;
}
export async function recoverScreenshot(
  input: Frame,
  opts: RecoveryOptions,
  factory: Factory,
  progress: Progress = () => {},
) {
  if (!valid(input) || input.data.length !== input.width * input.height * 4)
    throw new Error("截图尺寸无效或超过限制");
  progress("准备截图", 1);
  const source = cropFrame(input, opts.region);
  if (opts.target && !valid(opts.target)) throw new Error("指定尺寸无效或超过限制");
  if (opts.mode === "crop") return searchCrop(source, opts, progress);
  progress("分析采样频谱", 3, id(source));
  const dimensions = inferSizes(source);
  const manual = opts.target ? [opts.target] : [];
  const initial = [...manual, ...dimensions];
  const stepRounds = rounds(Math.min(opts.rounds, 2));
  const phase =
    (stage: string, from: number, to: number, context?: string): PhaseProgress =>
    (fraction, detail) =>
      progress(stage, from + (to - from) * fraction, [context, detail].filter(Boolean).join(" · "));
  const direct = coarse(source, initial, stepRounds, [], phase("筛选可能尺寸", 6, 26));
  progress("准备精评", 26);
  const instance = await factory();
  const scratch = inverseScratch();
  const intermediateBuffer = new ResizeBuffer();
  const fineBuffer = new ResizeBuffer();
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
  if (confidentlyFinished()) {
    progress("已找到高置信度候选", 100, `精评 ${results.length} 组，已跳过后续尺寸`);
    return markLikely(results);
  }
  // 最强的像素网格也可能是中间尺寸，不能因它自身解不开图就丢弃。
  const intermediates = dimensions.filter((s) => !same(s, source)).slice(0, 4);
  for (let i = 0; i < intermediates.length; i++) {
    const intermediate = intermediates[i];
    const span = 52 / intermediates.length;
    const from = 46 + i * span;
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
    const stageSizes = [...manual, ...inferSizes(stage, 12), ...dimensions.slice(0, 5)].filter(
      (s) => !same(s, source) && !same(s, intermediate),
    );
    const coarseResults = coarse(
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
    if (i + 1 < intermediates.length && confidentlyFinished()) {
      progress(
        "已找到高置信度候选",
        100,
        `中间尺寸 ${i + 1}/${intermediates.length}，精评 ${results.length} 组，已跳过后续尺寸`,
      );
      return markLikely(results);
    }
  }
  const best = markLikely(results);
  progress("候选排序完成", 100, `精评 ${results.length} 组`);
  return best;
}

export async function renderRecovery(
  input: Frame,
  region: Region,
  plan: Plan,
  factory: Factory,
  repair = false,
): Promise<Frame> {
  let frame = cropFrame(input, region);
  const visibleSize = { width: frame.width, height: frame.height };
  if (plan.padding) {
    const p = plan.padding,
      size = plan.sizes[0],
      dest = blank(size);
    for (let y = 0; y < frame.height; y++)
      dest.data.set(
        frame.data.subarray(y * frame.width * 4, (y + 1) * frame.width * 4),
        ((y + p.top) * size.width + p.left) * 4,
      );
    // 缺失区 alpha 为零，随同原始像素置换，永不自动填色。
    frame = dest;
  } else
    for (let i = 0; i < plan.sizes.length; i++)
      frame = inverseResize(frame, plan.sizes[i], i < plan.sizes.length - 1 ? 5 : 3);
  const engine = createEngine(await factory(), frame.width, frame.height);
  engine.prepare(new ImageData(frame.data, frame.width, frame.height));
  const result = engine.render(plan.round);
  if (!repair || !plan.padding) return result;
  // 独立掩码使用同一置换；输入原本透明的像素仍为有效像素。
  const mask = blank(frame);
  const p = plan.padding;
  for (let y = 0; y < visibleSize.height; y++)
    for (let x = 0; x < visibleSize.width; x++) {
      mask.data[((y + p.top) * frame.width + x + p.left) * 4 + 3] = 255;
    }
  engine.prepare(new ImageData(mask.data, mask.width, mask.height));
  const validity = engine.render(plan.round);
  return repairMissing(result, validity.data);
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
