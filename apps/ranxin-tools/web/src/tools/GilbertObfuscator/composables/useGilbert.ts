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
