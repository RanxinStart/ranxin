import initWasm from "./gilbert.wasm?init";
import {
  type Candidate,
  type Frame,
  makeThumbnail,
  type RecoveryOptions,
  type RefineOptions,
  recoverScreenshot,
  refineCandidate,
  renderRecovery,
} from "./screenshotRecovery";

export type ScreenshotRequest =
  | { type: "search"; image: Frame; options: RecoveryOptions }
  | { type: "refine"; index: number; options: RefineOptions }
  | { type: "batch"; index: number }
  | { type: "preview"; index: number; repair?: boolean };

export type ScreenshotResponse =
  | { type: "progress"; stage: string; value: number; detail?: string }
  | {
      type: "results";
      batch: number;
      kind: "search" | "refine" | "batch";
      prevBatch?: number;
      candidates: Candidate[];
      thumbs: (Frame | null)[];
    }
  | { type: "thumb"; batch: number; index: number; image: Frame }
  | { type: "preview"; batch: number; index: number; image: Frame }
  | { type: "error"; message: string };

type Batch = { candidates: Candidate[]; thumbs: (Frame | null)[] };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ScreenshotRequest>) => void) | null;
  postMessage(message: ScreenshotResponse, transfer?: Transferable[]): void;
};

let source: Frame | undefined, options: RecoveryOptions | undefined;
const batches: Batch[] = [];
let currentBatch = -1,
  job = 0;

const idle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function pushBatch(candidates: Candidate[]): number {
  batches.push({ candidates, thumbs: new Array(candidates.length).fill(null) });
  if (batches.length > 8) batches.shift();
  currentBatch = batches.length - 1;
  return currentBatch;
}

/** 后台逐个渲染候选缩略图；不 transfer 缓存数组以便切回旧批次时直接复用，每项之间让出事件循环处理预览请求。 */
async function streamThumbs(batchIndex: number, myJob: number) {
  const batch = batches[batchIndex];
  if (!batch || !source || !options) return;
  const region = options.region;
  for (let i = 0; i < batch.candidates.length; i++) {
    if (myJob !== job) return;
    let thumb = batch.thumbs[i];
    if (!thumb) {
      const full = await renderRecovery(
        source,
        region,
        batch.candidates[i].plan,
        () => initWasm(),
        false,
      );
      if (myJob !== job) return;
      thumb = makeThumbnail(full, 256);
      batch.thumbs[i] = thumb;
    }
    scope.postMessage({ type: "thumb", batch: batchIndex, index: i, image: thumb });
    await idle();
  }
}

scope.onmessage = async ({ data }) => {
  try {
    if (data.type === "search") {
      const myJob = ++job;
      source = data.image;
      options = data.options;
      batches.length = 0;
      currentBatch = -1;
      let lastStage = "",
        lastSent = 0;
      const candidates = await recoverScreenshot(
        source,
        options,
        () => initWasm(),
        (stage, value, detail) => {
          const now = performance.now();
          if (value < 100 && stage === lastStage && now - lastSent < 65) return;
          lastStage = stage;
          lastSent = now;
          scope.postMessage({ type: "progress", stage, value, detail });
        },
      );
      if (myJob !== job) return;
      const index = pushBatch(candidates);
      const batch = batches[index];
      scope.postMessage({
        type: "results",
        batch: index,
        kind: "search",
        candidates: batch.candidates,
        thumbs: batch.thumbs,
      });
      await streamThumbs(index, myJob);
    } else if (data.type === "refine") {
      const batch = batches[currentBatch];
      if (!source || !options || !batch?.candidates[data.index]) return;
      const myJob = ++job;
      const prevBatch = currentBatch;
      scope.postMessage({
        type: "progress",
        stage: "准备定向精修",
        value: 1,
        detail: `基于第 ${data.index + 1} 个候选`,
      });
      const candidates = await refineCandidate(
        source,
        options.region,
        batch.candidates[data.index].plan,
        data.options,
        (stage, value, detail) => scope.postMessage({ type: "progress", stage, value, detail }),
      );
      if (myJob !== job) return;
      const index = pushBatch(candidates);
      const created = batches[index];
      scope.postMessage({
        type: "results",
        batch: index,
        kind: "refine",
        prevBatch,
        candidates: created.candidates,
        thumbs: created.thumbs,
      });
      await streamThumbs(index, myJob);
    } else if (data.type === "batch") {
      if (data.index < 0 || data.index >= batches.length) return;
      const myJob = ++job;
      currentBatch = data.index;
      const batch = batches[currentBatch];
      scope.postMessage({
        type: "results",
        batch: currentBatch,
        kind: "batch",
        candidates: batch.candidates,
        thumbs: [...batch.thumbs],
      });
      await streamThumbs(currentBatch, myJob);
    } else if (source && options && batches[currentBatch]?.candidates[data.index]) {
      const batchAtStart = currentBatch,
        myJob = job;
      const result = await renderRecovery(
        source,
        options.region,
        batches[batchAtStart].candidates[data.index].plan,
        () => initWasm(),
        !!data.repair,
      );
      if (myJob !== job || currentBatch !== batchAtStart) return;
      scope.postMessage(
        { type: "preview", batch: batchAtStart, index: data.index, image: result },
        [result.data.buffer],
      );
    }
  } catch (error) {
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "截图搜寻失败",
    });
  }
};
