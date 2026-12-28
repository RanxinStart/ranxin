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
  | {
      type: "restore";
      batch: number;
      candidates: Candidate[];
      missingThumbs: number[];
      source?: { image: Frame; options: RecoveryOptions };
    }
  | { type: "preview"; index: number; repair?: boolean };

export type ScreenshotResponse =
  | { type: "progress"; stage: string; value: number; detail?: string }
  | {
      type: "results";
      batch: number;
      kind: "search" | "refine";
      candidates: Candidate[];
      thumbs: (Frame | null)[];
    }
  | { type: "thumb"; batch: number; index: number; image: Frame }
  | { type: "preview"; batch: number; index: number; repair: boolean; image: Frame }
  | { type: "error"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ScreenshotRequest>) => void) | null;
  postMessage(message: ScreenshotResponse, transfer?: Transferable[]): void;
};

let source: Frame | undefined, options: RecoveryOptions | undefined;
let activeCandidates: Candidate[] = [];
let currentBatch = -1,
  job = 0;

const idle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function publish(kind: "search" | "refine", candidates: Candidate[], myJob: number) {
  activeCandidates = candidates;
  currentBatch++;
  scope.postMessage({
    type: "results",
    batch: currentBatch,
    kind,
    candidates,
    thumbs: new Array(candidates.length).fill(null),
  });
  return streamThumbs(candidates.keys(), myJob);
}

/** 缩略图由主线程按批次缓存，切回时只渲染缺项。 */
async function streamThumbs(indices: Iterable<number>, myJob: number) {
  if (!source || !options) return;
  const region = options.region;
  for (const index of indices) {
    if (myJob !== job) return;
    const full = await renderRecovery(
      source,
      region,
      activeCandidates[index].plan,
      () => initWasm(),
      false,
    );
    if (myJob !== job) return;
    const image = makeThumbnail(full, 256);
    scope.postMessage({ type: "thumb", batch: currentBatch, index, image }, [image.data.buffer]);
    await idle();
  }
}

scope.onmessage = async ({ data }) => {
  try {
    if (data.type === "search") {
      const myJob = ++job;
      source = data.image;
      options = data.options;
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
      await publish("search", candidates, myJob);
    } else if (data.type === "refine") {
      if (!source || !options || !activeCandidates[data.index]) return;
      const myJob = ++job;
      scope.postMessage({
        type: "progress",
        stage: "准备定向精修",
        value: 1,
        detail: `基于第 ${data.index + 1} 个候选`,
      });
      const candidates = await refineCandidate(
        source,
        options.region,
        activeCandidates[data.index].plan,
        data.options,
        (stage, value, detail) => scope.postMessage({ type: "progress", stage, value, detail }),
      );
      if (myJob !== job) return;
      await publish("refine", candidates, myJob);
    } else if (data.type === "restore") {
      if (data.source) {
        source = data.source.image;
        options = data.source.options;
      }
      activeCandidates = data.candidates;
      currentBatch = data.batch;
      await streamThumbs(data.missingThumbs, ++job);
    } else if (source && options && activeCandidates[data.index]) {
      const batchAtStart = currentBatch,
        myJob = job;
      const result = await renderRecovery(
        source,
        options.region,
        activeCandidates[data.index].plan,
        () => initWasm(),
        !!data.repair,
      );
      if (myJob !== job || currentBatch !== batchAtStart) return;
      scope.postMessage(
        {
          type: "preview",
          batch: batchAtStart,
          index: data.index,
          repair: !!data.repair,
          image: result,
        },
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
