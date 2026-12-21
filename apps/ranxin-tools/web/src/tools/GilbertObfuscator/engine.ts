import { NORMAL_DROP_RATIO } from "./composables/useGilbert";

interface Kernel {
  memory: WebAssembly.Memory;
  init(w: number, h: number): void;
  prepare(): void;
  render(shift: number): void;
  score(shift: number, stride: number): number;
}

export function createEngine(instance: WebAssembly.Instance, width: number, height: number) {
  const wasm = instance.exports as unknown as Kernel;
  const n = width * height;
  const page = 65536;
  const bytes = page + n * 12;
  if (bytes >= 2 ** 31) throw new Error("图片过大，请缩小后重试");
  const pages = Math.ceil((bytes - wasm.memory.buffer.byteLength) / page);
  if (pages > 0) wasm.memory.grow(pages);
  wasm.init(width, height);
  const raster = new Uint8ClampedArray(wasm.memory.buffer, page + 8 * n, 4 * n);
  const step = Math.round(((Math.sqrt(5) - 1) / 2) * n);
  function offset(round: number) {
    return (((round * step) % n) + n) % n;
  }
  // Use the same sample for all candidates. Avoid sampling a fixed column.
  const stride = Math.ceil(n / 100000);
  return {
    width,
    height,
    prepare(image: ImageData) {
      if (image.width !== width || image.height !== height) throw new Error("图片尺寸不匹配");
      raster.set(image.data);
      wasm.prepare();
    },
    render(round: number) {
      wasm.render(offset(round));
      return new ImageData(raster.slice(), width, height);
    },
    offset,
    score: (round: number) => wasm.score(offset(round), stride),
  };
}

export type Engine = ReturnType<typeof createEngine>;
export const MAX_AUTO_ROUNDS = 50;
export const MAX_CANDIDATES = MAX_AUTO_ROUNDS * 2;

// Always score offsets from the original image. Keep both frontiers across pauses.
export function* search(engine: Engine, skipInitial: boolean) {
  const visited = new Set([0]);
  const initial = engine.score(0);
  const previous = [initial, initial];
  for (let round = 1; round <= MAX_AUTO_ROUNDS; round++) {
    const candidates = [];
    for (const side of [0, 1]) {
      const position = side === 0 ? -round : round;
      const offset = engine.offset(position);
      if (visited.has(offset)) continue;
      visited.add(offset);
      const score = engine.score(position);
      candidates.push({ position, score, found: score < previous[side] * NORMAL_DROP_RATIO });
      previous[side] = score;
    }
    if (!candidates.length) return;
    const checked = visited.size - 1; // 初始图仅作基准，不计入候选。
    candidates.sort((a, b) => a.score - b.score);
    if (round === 1 && !skipInitial && initial < candidates[0].score * NORMAL_DROP_RATIO)
      yield { checked, position: 0, score: initial, found: true, more: true };
    const [best, other] = candidates;
    yield { checked, ...best, more: !!other?.found };
    if (other?.found) yield { checked, ...other, more: false };
  }
}
