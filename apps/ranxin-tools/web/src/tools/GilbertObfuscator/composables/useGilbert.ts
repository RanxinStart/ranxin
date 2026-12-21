/**
 * Gilbert 空间填充曲线（广义 Hilbert 曲线，支持任意 W×H 矩形）+ 图片像素置换
 *
 * 曲线算法移植自 https://github.com/jakubcerveny/gilbert 的官方 JS port
 * （SPDX-License-Identifier: BSD-2-Clause, Copyright (c) 2024 abetusk），
 * 原实现见 https://github.com/jakubcerveny/gilbert/blob/master/ports/gilbert.js
 * 移植时将对象参数改为标量参数、结果写入共享 holder，消除逐像素对象分配。
 *
 * 本文件刻意保持零 import（不依赖 Vue / DOM 之外的任何模块），
 * 以便用 Node 脚本离线验证双射性与互逆性。
 *
 * 混淆语义（perm[s] = 沿曲线第 s 步像素的光栅下标 y*w+x）：
 *   L = round((√5-1)/2 × n) —— 黄金比例偏移步数
 *   混淆:   out[perm[(s+L)%n]] = in[perm[s]] —— 像素沿曲线前移 L 步
 *   解混淆: out[perm[s]]       = in[perm[(s+L)%n]] —— 后移 L 步
 * 与小番茄混淆（xiaofanqiehunxiao.com）等通用在线工具逐像素兼容，
 * 其混淆的图片可用本工具解混淆，反之亦然。
 */

// ============================================================
// Gilbert 曲线核心（2D）
// ============================================================

function sgn(x: number): number {
  if (x < 0) return -1;
  if (x > 0) return 1;
  return 0;
}

/** d2xy 递归结果共享 holder（避免每次调用分配对象） */
const _pt = { x: 0, y: 0 };

/**
 * d2xy 递归体：在以 p 为起点、a 为主轴向量、b 为副轴向量的矩形内，
 * 定位曲线序号 dst_idx 对应的坐标（cur_idx 为当前块在整条曲线上的起始序号）。
 *
 * 注意：Math.floor(x/2) 的负数向下取整语义必须逐字保留（负坐标时与
 * trunc/右移语义不同，改写会破坏曲线连续性）。
 */
function d2xyRec(
  dst: number,
  cur: number,
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): void {
  const w = Math.abs(ax + ay);
  const h = Math.abs(bx + by);
  const dax = sgn(ax);
  const day = sgn(ay);
  const dbx = sgn(bx);
  const dby = sgn(by);
  const di = dst - cur;

  // 退化基例：单行 / 单列直接沿轴步进
  if (h === 1) {
    _pt.x = px + dax * di;
    _pt.y = py + day * di;
    return;
  }
  if (w === 1) {
    _pt.x = px + dbx * di;
    _pt.y = py + dby * di;
    return;
  }

  let a2x = Math.floor(ax / 2);
  let a2y = Math.floor(ay / 2);
  let b2x = Math.floor(bx / 2);
  let b2y = Math.floor(by / 2);
  const w2 = Math.abs(a2x + a2y);
  const h2 = Math.abs(b2x + b2y);

  if (2 * w > 3 * h) {
    // 宽块：沿主轴 a 切半
    if (w2 % 2 !== 0 && w > 2) {
      a2x += dax;
      a2y += day;
    }
    const nxt = cur + Math.abs((a2x + a2y) * (bx + by));
    if (cur <= dst && dst < nxt) {
      d2xyRec(dst, cur, px, py, a2x, a2y, bx, by);
      return;
    }
    d2xyRec(dst, nxt, px + a2x, py + a2y, ax - a2x, ay - a2y, bx, by);
    return;
  }

  // 标准块：三段式（小副轴块 → 长主轴条带 → 翻转块）
  if (h2 % 2 !== 0 && h > 2) {
    b2x += dbx;
    b2y += dby;
  }
  let nxt = cur + Math.abs((b2x + b2y) * (a2x + a2y));
  if (cur <= dst && dst < nxt) {
    d2xyRec(dst, cur, px, py, b2x, b2y, a2x, a2y);
    return;
  }
  cur = nxt;
  nxt = cur + Math.abs((ax + ay) * (bx - b2x + (by - b2y)));
  if (cur <= dst && dst < nxt) {
    d2xyRec(dst, cur, px + b2x, py + b2y, ax, ay, bx - b2x, by - b2y);
    return;
  }
  d2xyRec(
    dst,
    nxt,
    px + (ax - dax) + (b2x - dbx),
    py + (ay - day) + (b2y - dby),
    -b2x,
    -b2y,
    -(ax - a2x),
    -(ay - a2y),
  );
}

/** 曲线序号 → 坐标（d ∈ [0, w*h)） */
export function gilbertD2xy(idx: number, w: number, h: number): { x: number; y: number } {
  if (w >= h) d2xyRec(idx, 0, 0, 0, w, 0, 0, h);
  else d2xyRec(idx, 0, 0, 0, 0, h, w, 0);
  return { x: _pt.x, y: _pt.y };
}

/** in_bounds2 标量版：判断点 (qx,qy) 是否在以 s 为起点、a+b 为对角线的矩形内 */
function inBounds2(
  qx: number,
  qy: number,
  sx: number,
  sy: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): boolean {
  const dx = ax + bx;
  const dy = ay + by;
  if (dx < 0) {
    if (qx > sx || qx <= sx + dx) return false;
  } else if (qx < sx || qx >= sx + dx) return false;
  if (dy < 0) {
    if (qy > sy || qy <= sy + dy) return false;
  } else if (qy < sy || qy >= sy + dy) return false;
  return true;
}

/** xy2d 递归体：返回点 (qx,qy) 的曲线序号 */
function xy2dRec(
  idx: number,
  qx: number,
  qy: number,
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const w = Math.abs(ax + ay);
  const h = Math.abs(bx + by);
  const dax = sgn(ax);
  const day = sgn(ay);
  const dbx = sgn(bx);
  const dby = sgn(by);

  if (h === 1) {
    return idx + dax * (qx - px) + day * (qy - py);
  }
  if (w === 1) {
    return idx + dbx * (qx - px) + dby * (qy - py);
  }

  let a2x = Math.floor(ax / 2);
  let a2y = Math.floor(ay / 2);
  let b2x = Math.floor(bx / 2);
  let b2y = Math.floor(by / 2);
  const w2 = Math.abs(a2x + a2y);
  const h2 = Math.abs(b2x + b2y);

  if (2 * w > 3 * h) {
    if (w2 % 2 !== 0 && w > 2) {
      a2x += dax;
      a2y += day;
    }
    if (inBounds2(qx, qy, px, py, a2x, a2y, bx, by)) {
      return xy2dRec(idx, qx, qy, px, py, a2x, a2y, bx, by);
    }
    idx += Math.abs((a2x + a2y) * (bx + by));
    return xy2dRec(idx, qx, qy, px + a2x, py + a2y, ax - a2x, ay - a2y, bx, by);
  }

  if (h2 % 2 !== 0 && h > 2) {
    b2x += dbx;
    b2y += dby;
  }
  if (inBounds2(qx, qy, px, py, b2x, b2y, a2x, a2y)) {
    return xy2dRec(idx, qx, qy, px, py, b2x, b2y, a2x, a2y);
  }
  idx += Math.abs((b2x + b2y) * (a2x + a2y));
  const px2 = px + b2x;
  const py2 = py + b2y;
  if (inBounds2(qx, qy, px2, py2, ax, ay, bx - b2x, by - b2y)) {
    return xy2dRec(idx, qx, qy, px2, py2, ax, ay, bx - b2x, by - b2y);
  }
  idx += Math.abs((ax + ay) * (bx - b2x + (by - b2y)));
  return xy2dRec(
    idx,
    qx,
    qy,
    px + (ax - dax) + (b2x - dbx),
    py + (ay - day) + (b2y - dby),
    -b2x,
    -b2y,
    -(ax - a2x),
    -(ay - a2y),
  );
}

/** 坐标 → 曲线序号（主要用于与 d2xy 交叉验证互逆性） */
export function gilbertXy2d(x: number, y: number, w: number, h: number): number {
  if (w >= h) return xy2dRec(0, x, y, 0, 0, w, 0, 0, h);
  return xy2dRec(0, x, y, 0, 0, 0, h, w, 0);
}

// ============================================================
// 置换表与像素置换
// ============================================================

/**
 * 构建 Gilbert 置换表：perm[d] = 沿曲线第 d 步像素的光栅下标（y*w+x）。
 * 对任意 w,h ≥ 1 是 [0, w*h) 的双射（曲线按构造覆盖每个格子恰一次）。
 */
export function buildPermutation(w: number, h: number): Uint32Array {
  const n = w * h;
  const perm = new Uint32Array(n);
  for (let d = 0; d < n; d++) {
    if (w >= h) d2xyRec(d, 0, 0, 0, w, 0, 0, h);
    else d2xyRec(d, 0, 0, 0, 0, h, w, 0);
    perm[d] = _pt.y * w + _pt.x;
  }
  return perm;
}

/**
 * 对 32 位像素数组做黄金比例循环移位置换（纯 Node 可测核心）
 *
 * 偏移量 L = round((√5-1)/2 × n)（黄金比例，保证 L 与 n 互质的概率高，
 * 视觉打散效果好）。增量索引替代取模，千万像素级也无性能压力。
 *
 * @param inverse false = 混淆（前移 L 步）out[perm[(s+L)%n]] = in[perm[s]]
 *                true  = 解混淆（后移 L 步）out[perm[s]] = in[perm[(s+L)%n]]
 */
export function permutePixels(src: Uint32Array, perm: Uint32Array, inverse: boolean): Uint32Array {
  const n = perm.length;
  const out = new Uint32Array(n);
  let j = Math.round(((Math.sqrt(5) - 1) / 2) * n) % n;
  if (inverse) {
    for (let s = 0; s < n; s++) {
      out[perm[s]] = src[perm[j]];
      if (++j === n) j = 0;
    }
  } else {
    for (let s = 0; s < n; s++) {
      out[perm[j]] = src[perm[s]];
      if (++j === n) j = 0;
    }
  }
  return out;
}

/** 混淆 ImageData（返回新对象，不改入参） */
export function obfuscateImageData(src: ImageData, perm: Uint32Array): ImageData {
  const out32 = permutePixels(new Uint32Array(src.data.buffer), perm, false);
  return new ImageData(new Uint8ClampedArray(out32.buffer as ArrayBuffer), src.width, src.height);
}

/** 解混淆 ImageData（返回新对象，不改入参） */
export function deobfuscateImageData(src: ImageData, perm: Uint32Array): ImageData {
  const out32 = permutePixels(new Uint32Array(src.data.buffer), perm, true);
  return new ImageData(new Uint8ClampedArray(out32.buffer as ArrayBuffer), src.width, src.height);
}

// ============================================================
// 自动寻找正常图片：块连接处平滑度与双向搜索
// ============================================================

/** 曲线相邻关系：光栅下标 → 曲线上一步 / 下一步的像素光栅下标 */
export interface GilbertConnectionMap {
  prev: Uint32Array;
  next: Uint32Array;
}

/** 预计算每个像素在 Gilbert 曲线上的前后邻居，供每轮平滑度校验复用 */
export function buildConnectionMap(perm: Uint32Array): GilbertConnectionMap {
  const n = perm.length;
  const prev = new Uint32Array(n);
  const next = new Uint32Array(n);
  for (let d = 0; d < n; d++) {
    const r = perm[d];
    next[r] = perm[(d + 1) % n];
    prev[r] = perm[(d - 1 + n) % n];
  }
  return { prev, next };
}

/**
 * 块连接处平滑度：只统计「光栅相邻但曲线上不相邻」的像素对。
 *
 * 曲线上相邻的两像素在混淆前后都来自原图相邻位置，无法区分是否正常；
 * 其余相邻对在混淆后会被沿曲线搬到原图远处，只有恢复到正常图时才重新平滑。
 * 返回每对 RGB 绝对差的平均值，越小越接近正常图。
 */
export function connectionSmoothness(src: ImageData, map: GilbertConnectionMap): number {
  const { width: w, height: h, data } = src;
  const { prev, next } = map;
  let sum = 0;
  let count = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const r = y * w + x;
      const i = r * 4;
      if (x + 1 < w) {
        const r2 = r + 1;
        if (r2 !== next[r] && r2 !== prev[r]) {
          const j = r2 * 4;
          sum +=
            Math.abs(data[i] - data[j]) +
            Math.abs(data[i + 1] - data[j + 1]) +
            Math.abs(data[i + 2] - data[j + 2]);
          count++;
        }
      }
      if (y + 1 < h) {
        const r2 = r + w;
        if (r2 !== next[r] && r2 !== prev[r]) {
          const j = r2 * 4;
          sum +=
            Math.abs(data[i] - data[j]) +
            Math.abs(data[i + 1] - data[j + 1]) +
            Math.abs(data[i + 2] - data[j + 2]);
          count++;
        }
      }
    }
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * 判定「正常」的相对阈值：候选色差低于当前基线该比例即认为恢复。
 * 0.5 对大面积白底/黑白块图片过严（正常态与混淆态色差可能只差两三成），
 * 0.75 在渐变、白底彩块、条纹、棋盘格样例中都能命中，随机噪声图不误判。
 */
export const NORMAL_DROP_RATIO = 0.75;

/** 一轮搜索结果：某一方向出现骤降即为正常；否则沿主方向继续 */
export interface SearchStep {
  next: ImageData;
  score: number;
  found: boolean;
}

/**
 * 双向各跑一轮检测骤降，命中时返回该方向结果。
 *
 * 块连接处色差在非正常态几乎恒定，只在恢复那一刻大幅下降，因此不能用
 * 「比上一轮更低」判定；这里用相对当前基线的比例阈值，无固定阈值。
 * 未命中时沿 direction 主方向推进，避免两个方向来回游走。
 */
export function searchStep(
  current: ImageData,
  perm: Uint32Array,
  map: GilbertConnectionMap,
  baselineScore: number,
  direction: 1 | -1 = -1,
): SearchStep {
  const forward = obfuscateImageData(current, perm);
  const backward = deobfuscateImageData(current, perm);
  const forwardScore = connectionSmoothness(forward, map);
  const backwardScore = connectionSmoothness(backward, map);
  const drop = baselineScore * NORMAL_DROP_RATIO;
  if (forwardScore < drop) return { next: forward, score: forwardScore, found: true };
  if (backwardScore < drop) return { next: backward, score: backwardScore, found: true };
  const next = direction === 1 ? forward : backward;
  const score = direction === 1 ? forwardScore : backwardScore;
  return { next, score, found: false };
}

// ============================================================
// 保存文件名生成
// ============================================================

const RAND_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** 单个随机字母数字字符（拒绝采样消除模偏差：256 % 62 != 0） */
function randChar(): string {
  const buf = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < 248) return RAND_ALPHABET[buf[0] % 62];
  }
}

/**
 * 生成保存文件名：YYYY-MM-DD_HHMMSS-XXXX.png
 * 本地时间精确到秒 + 4 位随机字母数字（后端按此格式严格校验）。
 */
export function genTimestampName(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}` +
    `_${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}` +
    `-${randChar()}${randChar()}${randChar()}${randChar()}.png`
  );
}
