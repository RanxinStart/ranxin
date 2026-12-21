// AssemblyScript 0.28.8. Copy to gilbert.ts outside the app, then run
// asc gilbert.ts -O3 --runtime stub --noAssert -o gilbert.wasm
// Gilbert traversal adapted from jakubcerveny/gilbert ports/gilbert.js
// BSD-2-Clause, Copyright (c) 2024 abetusk.
// After page zero: raster -> curve index, curve pixels, raster I/O.
const base: i32 = 65536;
let width: i32, size: i32, cursor: i32;

function walk(x: i32, y: i32, ax: i32, ay: i32, bx: i32, by: i32): void {
  const w = abs(ax + ay),
    h = abs(bx + by);
  const dx = ax / w,
    dy = ay / w,
    ex = bx / h,
    ey = by / h;
  if (h == 1 || w == 1) {
    for (let i = 0; i < w * h; i++) {
      store<i32>(base + 4 * (x + y * width), cursor++);
      x += h == 1 ? dx : ex;
      y += h == 1 ? dy : ey;
    }
    return;
  }
  // Signed shifts match Math.floor even on reversed segments.
  let a = ax >> 1,
    b = ay >> 1,
    c = bx >> 1,
    d = by >> 1;
  if (2 * w > 3 * h) {
    if ((a + b) & 1 && w > 2) {
      a += dx;
      b += dy;
    }
    walk(x, y, a, b, bx, by);
    walk(x + a, y + b, ax - a, ay - b, bx, by);
  } else {
    if ((c + d) & 1 && h > 2) {
      c += ex;
      d += ey;
    }
    walk(x, y, c, d, a, b);
    walk(x + c, y + d, ax, ay, bx - c, by - d);
    walk(x + ax - dx + c - ex, y + ay - dy + d - ey, -c, -d, a - ax, b - ay);
  }
}

export function init(w: i32, h: i32): void {
  width = w;
  size = w * h;
  cursor = 0;
  if (w >= h) walk(0, 0, w, 0, 0, h);
  else walk(0, 0, 0, h, w, 0);
}
function index(r: i32): i32 {
  return load<i32>(base + 4 * r);
}
function pixel(i: i32, shift: i32): i32 {
  const j = i - shift;
  return base + 4 * (size + (j < 0 ? j + size : j));
}
export function prepare(): void {
  for (let r = 0; r < size; r++) store<i32>(pixel(index(r), 0), load<i32>(base + 8 * size + 4 * r));
}
export function render(shift: i32): void {
  for (let r = 0; r < size; r++)
    store<i32>(base + 8 * size + 4 * r, load<i32>(pixel(index(r), shift)));
}
function difference(a: i32, b: i32): i32 {
  return (
    abs(i32(load<u8>(a)) - i32(load<u8>(b))) +
    abs(i32(load<u8>(a + 1)) - i32(load<u8>(b + 1))) +
    abs(i32(load<u8>(a + 2)) - i32(load<u8>(b + 2)))
  );
}
export function score(shift: i32, stride: i32): f64 {
  let sum: f64 = 0,
    count: i32 = 0;
  // Stratified sampling prevents regular patterns from aliasing the stride.
  let seed: u32 = 12345;
  for (let start = 0; start < size; start += stride) {
    seed = seed * 1664525 + 1013904223;
    const r = start + i32((seed >> 8) % u32(min(stride, size - start)));
    const i = index(r);
    for (let axis = 0; axis < 2; axis++) {
      if (axis == 0 && (r + 1) % width == 0) continue;
      const neighbor = r + (axis == 0 ? 1 : width);
      if (neighbor >= size) continue;
      const j = index(neighbor),
        gap = abs(i - j);
      if (gap == 1 || gap == size - 1) continue;
      sum += difference(pixel(i, shift), pixel(j, shift));
      count++;
    }
  }
  return count ? sum / count : 0;
}
