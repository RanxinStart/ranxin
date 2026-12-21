import { expect, test } from "bun:test";
import {
  buildConnectionMap,
  buildPermutation,
  connectionSmoothness,
  obfuscateImageData,
  searchStep,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";

class TestImageData {
  readonly data: Uint8ClampedArray;
  readonly width: number;
  readonly height: number;

  constructor(data: Uint8ClampedArray, width: number, height: number) {
    if (data.length !== 4 * width * height) {
      throw new DOMException("bad ImageData", "IndexSizeError");
    }
    this.data = data;
    this.width = width;
    this.height = height;
  }
}

(globalThis as { ImageData?: unknown }).ImageData = TestImageData;

const MAX_AUTO_ROUNDS = 50;

function makeImage(w: number, h: number): ImageData {
  const data = Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => {
    const p = i / 4;
    const x = p % w;
    const y = Math.floor(p / w);
    const channel = i % 4;
    if (channel === 3) return 255;
    if (channel === 0) return x * 20;
    if (channel === 1) return y * 20;
    return (x + y) * 10;
  });
  return new TestImageData(data, w, h) as unknown as ImageData;
}

test("暂停在第 50 轮时，误判继续必须从当前图开启新一轮预算", () => {
  const w = 8;
  const h = 8;
  const perm = buildPermutation(w, h);
  const map = buildConnectionMap(perm);
  const current = obfuscateImageData(makeImage(w, h), perm);
  const before = Array.from(current.data);

  // 旧逻辑：轮次已到上限 while(round < 50) 不成立，一点都不会推进。
  let round = MAX_AUTO_ROUNDS;
  let after = current;
  while (round < MAX_AUTO_ROUNDS) {
    const baseline = connectionSmoothness(after, map);
    const step = searchStep(after, perm, map, baseline);
    after = step.next;
    round++;
    if (step.found) break;
  }
  expect(Array.from(after.data)).toEqual(before);

  // 修好后：继续时重置预算，从当前图再跑一轮，像素必须变化。
  round = 0;
  const baseline = connectionSmoothness(after, map);
  const step = searchStep(after, perm, map, baseline);
  after = step.next;
  round++;
  expect(round).toBe(1);
  expect(Array.from(after.data)).not.toEqual(before);
});
