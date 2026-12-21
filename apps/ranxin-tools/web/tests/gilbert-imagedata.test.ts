import { expect, test } from "bun:test";
import {
  buildConnectionMap,
  buildPermutation,
  connectionSmoothness,
  deobfuscateImageData,
  obfuscateImageData,
  searchStep,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";

/**
 * Bun 没有浏览器 ImageData，按浏览器构造校验实现最小替身：
 * data.length 必须等于 4 * width * height，否则抛 IndexSizeError。
 */
class TestImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    if (data.length !== 4 * width * height) {
      throw new DOMException(
        "Failed to construct 'ImageData': The input data length is not equal to (4 * width * height).",
        "IndexSizeError",
      );
    }
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

(globalThis as { ImageData?: unknown }).ImageData = TestImageData;

// 2×2 像素，每通道填入可区分的值；足以覆盖置换与互逆，且不产生大对象。
const W = 2;
const H = 2;
const src = new TestImageData(
  Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) => i + 1),
  W,
  H,
) as unknown as ImageData;
const perm = buildPermutation(W, H);

test("2×2 图片：混淆后可解混淆还原，且 ImageData 长度合法", () => {
  const obfuscated = obfuscateImageData(src, perm);
  expect(obfuscated.data).toHaveLength(W * H * 4);
  expect(Array.from(deobfuscateImageData(obfuscated, perm).data)).toEqual(Array.from(src.data));
});

function makeGradient(w: number, h: number): ImageData {
  const data = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => {
    const p = i / 4;
    const x = p % w;
    const y = Math.floor(p / w);
    const channel = i % 4;
    if (channel === 3) return 255;
    if (channel === 0) return x * 3;
    if (channel === 1) return y * 3;
    return (x + y) * 2;
  });
  return new TestImageData(data, w, h) as unknown as ImageData;
}

test("块连接处色差：混淆后升高，双向搜索可在 50 轮内还原", () => {
  const w = 64;
  const h = 64;
  const clean = makeGradient(w, h);
  const perm = buildPermutation(w, h);
  const map = buildConnectionMap(perm);
  const cleanScore = connectionSmoothness(clean, map);

  let obfuscated = clean;
  for (let i = 0; i < 3; i++) obfuscated = obfuscateImageData(obfuscated, perm);
  expect(connectionSmoothness(obfuscated, map)).toBeGreaterThan(cleanScore);

  let current = obfuscated;
  let applied = 0;
  for (let round = 0; round < 50; round++) {
    const baseline = connectionSmoothness(current, map);
    const step = searchStep(current, perm, map, baseline);
    current = step.next;
    applied++;
    if (step.found) break;
  }
  expect(applied).toBe(3);
  expect(Array.from(current.data)).toEqual(Array.from(clean.data));
});

test("大面积白底黑白块图片也能在 50 轮内还原", () => {
  const w = 64;
  const h = 64;
  const data = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => {
    const p = i / 4;
    const x = p % w;
    const y = Math.floor(p / w);
    const black = ((x >> 4) + (y >> 4)) % 2 === 0;
    const v = black ? 0 : 255;
    return i % 4 === 3 ? 255 : v;
  });
  const clean = new TestImageData(data, w, h) as unknown as ImageData;
  const perm = buildPermutation(w, h);
  const map = buildConnectionMap(perm);

  let current = clean;
  for (let i = 0; i < 3; i++) current = obfuscateImageData(current, perm);
  let applied = 0;
  for (let round = 0; round < 50; round++) {
    const baseline = connectionSmoothness(current, map);
    const step = searchStep(current, perm, map, baseline);
    current = step.next;
    applied++;
    if (step.found) break;
  }
  expect(applied).toBe(3);
  expect(Array.from(current.data)).toEqual(Array.from(clean.data));
});
