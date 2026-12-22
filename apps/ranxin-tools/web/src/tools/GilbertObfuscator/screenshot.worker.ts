import initWasm from "./gilbert.wasm?init";
import {
  type Candidate,
  type Frame,
  type RecoveryOptions,
  recoverScreenshot,
  renderRecovery,
} from "./screenshotRecovery";

export type ScreenshotRequest =
  | { type: "search"; image: Frame; options: RecoveryOptions }
  | { type: "preview"; index: number; repair?: boolean };

export type ScreenshotResponse =
  | { type: "progress"; stage: string; value: number; detail?: string }
  | { type: "results"; candidates: Candidate[] }
  | { type: "preview"; index: number; image: Frame }
  | { type: "error"; message: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ScreenshotRequest>) => void) | null;
  postMessage(message: ScreenshotResponse, transfer?: Transferable[]): void;
};
let source: Frame | undefined,
  options: RecoveryOptions | undefined,
  candidates: Candidate[] = [];
scope.onmessage = async ({ data }) => {
  try {
    if (data.type === "search") {
      source = data.image;
      options = data.options;
      let lastStage = "",
        lastSent = 0;
      candidates = await recoverScreenshot(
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
      scope.postMessage({ type: "results", candidates });
    } else if (source && options && candidates[data.index]) {
      const result = await renderRecovery(
        source,
        options.region,
        candidates[data.index].plan,
        () => initWasm(),
        !!data.repair,
      );
      scope.postMessage({ type: "preview", index: data.index, image: result }, [
        result.data.buffer,
      ]);
    }
  } catch (error) {
    scope.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "截图搜寻失败",
    });
  }
};
