import { expect, test } from "bun:test";
import {
  buildConnectionMap,
  buildPermutation,
  connectionSmoothness,
  permutePixels,
} from "../src/tools/GilbertObfuscator/composables/useGilbert";
import { createEngine, search } from "../src/tools/GilbertObfuscator/engine";

const module = await WebAssembly.compile(
  await Bun.file(
    new URL("../src/tools/GilbertObfuscator/gilbert.wasm", import.meta.url),
  ).arrayBuffer(),
);
class Pixels {
  constructor(
    readonly data: Uint8ClampedArray,
    readonly width: number,
    readonly height: number,
  ) {}
}
(globalThis as { ImageData?: unknown }).ImageData = Pixels;
function fixture(w: number, h: number) {
  const engine = createEngine(new WebAssembly.Instance(module), w, h);
  const src = new Uint32Array(w * h);
  for (let i = 0; i < src.length; i++) src[i] = 0xff000000 + Math.floor(i / w) * 256 + (i % w);
  function prepare(data: Uint32Array) {
    const image = new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer), w, h);
    engine.prepare(image);
    return image;
  }
  return { src, engine, prepare };
}
test("WASM 置换与色差逐项匹配原 JS 参考实现", () => {
  for (const [w, h] of [
    [1, 1],
    [2, 2],
    [1, 23],
    [37, 1],
    [8, 8],
    [33, 49],
    [72, 31],
    [201, 202],
  ]) {
    const { engine, src, prepare } = fixture(w, h);
    const perm = buildPermutation(w, h);
    const image = prepare(src);
    expect(engine.score(0)).toBe(connectionSmoothness(image, buildConnectionMap(perm)));
    for (const dir of [-1, 1]) {
      expect(new Uint32Array(engine.render(dir).data.buffer)).toEqual(
        permutePixels(src, perm, dir < 0),
      );
    }
  }
});
test("正反向均可找到多轮移位的原图，继续不会返回已拒绝的位置", () => {
  const { engine, src, prepare } = fixture(123, 87);
  const perm = buildPermutation(123, 87);
  for (const rounds of [-50, -7, -1, 0, 1, 7, 50]) {
    let data: Uint32Array = src;
    for (let i = 0; i < Math.abs(rounds); i++) data = permutePixels(data, perm, rounds < 0);
    prepare(data);
    const results = [...search(engine, false)];
    expect(results.at(-1)?.checked).toBe(100);
    const match = results.find((r) => r.found);
    expect(match?.position).toBe(rounds === 0 ? 0 : -rounds);
    expect(new Uint32Array(engine.render(match?.position ?? 0).data.buffer)).toEqual(src);
    expect(new Set(results.map((r) => r.position)).size).toBe(results.length);
  }
});
test("短周期不重复，纯色不误报", () => {
  const { engine, src, prepare } = fixture(2, 2);
  prepare(src.fill(0));
  expect([...search(engine, false)]).toEqual([
    { checked: 1, position: -1, score: 0, found: false, more: false },
  ]);
});

test("大图抽样能识别参考实现混淆后的原图", () => {
  const w = 1024,
    h = 768;
  const { engine, src, prepare } = fixture(w, h);
  for (let i = 0; i < src.length; i++)
    src[i] = 0xff000000 + ((i % w) >> 2) + (Math.floor(i / w) >> 2) * 256;
  prepare(permutePixels(src, buildPermutation(w, h), false));
  const match = search(engine, false).next().value;
  expect(match).toMatchObject({ position: -1, found: true });
  expect(new Uint32Array(engine.render(-1).data.buffer)).toEqual(src);
});

test("同轮先展示色差更小的候选，误判继续展示另一方向", () => {
  const { engine } = fixture(123, 87);
  const steps = search({ ...engine, score: (r) => (r === 1 ? 5 : r === -1 ? 10 : 30) }, false);
  expect(steps.next().value).toMatchObject({ checked: 2, position: 1, found: true, more: true });
  expect(steps.next().value).toMatchObject({ checked: 2, position: -1, found: true, more: false });
  expect(steps.next().value).toMatchObject({ checked: 4, position: -2, found: false });
});
