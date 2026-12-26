import { computed, onScopeDispose, type Ref, ref, shallowRef, watch } from "vue";
import type { ScreenshotRequest, ScreenshotResponse } from "../screenshot.worker";
import type { Candidate, Frame, Padding, RecoveryOptions, Region } from "../screenshotRecovery";

/** 截图搜寻 Worker 与交互状态：参数改动保留旧候选并标记 dirty，预览渲染不锁候选卡片。 */
export function useScreenshotSearch(
  source: ImageData,
  region: Ref<Region>,
  onApply: (image: ImageData) => void,
) {
  const original: Frame = {
    width: source.width,
    height: source.height,
    data: source.data,
  };
  const useScale = ref(true),
    useCrop = ref(true),
    manualTarget = ref(false),
    targetWidth = ref(original.width),
    targetHeight = ref(original.height),
    fixedPadding = ref(false),
    maxPadding = ref(16),
    margin = ref(6),
    rounds = ref(1),
    padding = ref<Padding>({ left: 0, top: 0, right: 0, bottom: 0 }),
    refineSpan = ref(16);

  const busy = ref(false),
    refineBusy = ref(false),
    previewBusy = ref(false),
    dirty = ref(false),
    progress = ref(0),
    stage = ref(""),
    detail = ref(""),
    error = ref(""),
    candidates = ref<Candidate[]>([]),
    thumbs = ref<(Frame | null)[]>([]),
    preview = shallowRef<ImageData | null>(null),
    selected = ref(-1),
    repaired = ref(false),
    batchHistory = ref<number[]>([]);

  let worker: Worker | undefined,
    currentBatch = 0;
  const active = computed(() => busy.value),
    canGoBack = computed(() => batchHistory.value.length > 0);

  function stop(clear = false) {
    worker?.terminate();
    worker = undefined;
    busy.value = false;
    refineBusy.value = false;
    previewBusy.value = false;
    detail.value = "";
    if (clear) {
      candidates.value = [];
      thumbs.value = [];
      batchHistory.value = [];
      preview.value = null;
      selected.value = -1;
      progress.value = 0;
      stage.value = "";
      dirty.value = false;
    } else {
      stage.value = candidates.value.length ? "已停止，保留当前已生成的候选" : "已停止，原图未改变";
    }
  }

  // 参数或框选变化只标记 dirty，保留旧候选供继续查看；点“开始搜寻”或提示条上的“重新搜寻”才替换。
  watch(
    [
      region,
      useScale,
      useCrop,
      manualTarget,
      targetWidth,
      targetHeight,
      fixedPadding,
      padding,
      maxPadding,
      margin,
      rounds,
    ],
    () => {
      if (candidates.value.length && !busy.value) dirty.value = true;
    },
    { deep: true },
  );

  onScopeDispose(() => stop(true));

  function buildOptions(currentRegion: Region): RecoveryOptions {
    const options: RecoveryOptions = {
      region: { ...currentRegion },
      scale: useScale.value,
      crop: useCrop.value,
      rounds: Math.max(1, Math.min(50, Math.round(rounds.value || 1))),
      margin: Math.max(0, Math.min(24, Math.round(margin.value || 0))),
    };
    if (manualTarget.value)
      options.target = {
        width: Math.round(targetWidth.value),
        height: Math.round(targetHeight.value),
      };
    if (useCrop.value) {
      options.maxPadding = Math.max(0, Math.min(64, Math.round(maxPadding.value || 0)));
      if (fixedPadding.value) options.padding = { ...padding.value };
    }
    return options;
  }

  function handleMessage(msg: ScreenshotResponse) {
    if (msg.type === "progress") {
      stage.value = msg.stage;
      progress.value = msg.value;
      detail.value = msg.detail || "";
    } else if (msg.type === "results") {
      if (msg.kind === "search") {
        batchHistory.value = [];
        dirty.value = false;
      } else if (msg.kind === "refine" && typeof msg.prevBatch === "number")
        batchHistory.value.push(msg.prevBatch);
      else if (
        msg.kind === "batch" &&
        batchHistory.value[batchHistory.value.length - 1] === msg.batch
      )
        batchHistory.value.pop();
      currentBatch = msg.batch;
      candidates.value = msg.candidates;
      thumbs.value = [...msg.thumbs];
      busy.value = false;
      refineBusy.value = false;
      previewBusy.value = false;
      progress.value = 100;
      stage.value = msg.candidates[0]?.likely
        ? "找到较可信候选，候选图片已自动展示"
        : msg.kind === "refine"
          ? `定向精修完成，共 ${msg.candidates.length} 项候选`
          : "未达到自动判定线，可直接看图挑选有轮廓的方向做定向精修";
      if (msg.candidates.length) requestPreview(0, false);
      else preview.value = null;
    } else if (msg.type === "thumb") {
      if (msg.batch === currentBatch && msg.index >= 0) thumbs.value[msg.index] = msg.image;
    } else if (msg.type === "preview") {
      if (msg.batch !== currentBatch || msg.index !== selected.value) return;
      preview.value = new ImageData(msg.image.data, msg.image.width, msg.image.height);
      previewBusy.value = false;
    } else {
      error.value = msg.message;
      stop(false);
    }
  }

  function ensureWorker() {
    const instance = new Worker(new URL("../screenshot.worker.ts", import.meta.url), {
      type: "module",
    });
    worker = instance;
    instance.onmessage = (event: MessageEvent<ScreenshotResponse>) => {
      if (worker !== instance) return;
      handleMessage(event.data);
    };
    instance.onerror = () => {
      if (worker !== instance) return;
      error.value = "截图搜寻线程异常";
      stop(false);
    };
    return instance;
  }

  function validRegion(r: Region) {
    return (
      Number.isInteger(r.x) &&
      Number.isInteger(r.y) &&
      Number.isInteger(r.width) &&
      Number.isInteger(r.height) &&
      r.x >= 0 &&
      r.y >= 0 &&
      r.width >= 2 &&
      r.height >= 2 &&
      r.x + r.width <= original.width &&
      r.y + r.height <= original.height
    );
  }

  function start(currentRegion: Region) {
    if (busy.value) return;
    stop(true);
    error.value = "";
    let options: RecoveryOptions;
    try {
      if (!validRegion(currentRegion)) throw new Error("有效范围超出图片边界或宽高无效");
      options = buildOptions(currentRegion);
      if (options.target && (!validSize(options.target.width) || !validSize(options.target.height)))
        throw new Error("指定原始宽高无效");
    } catch (e) {
      error.value = e instanceof Error ? e.message : "参数无效";
      return;
    }

    const instance = ensureWorker();
    currentBatch = 0;
    busy.value = true;
    dirty.value = false;
    stage.value = "正在分析截图";
    const bytes = original.data.slice();
    const request: ScreenshotRequest = {
      type: "search",
      image: { width: original.width, height: original.height, data: bytes },
      options,
    };
    instance.postMessage(request, [bytes.buffer]);
  }

  function validSize(v: number) {
    return Number.isInteger(v) && v >= 2 && v <= 6000;
  }

  function requestPreview(index: number, repair = false) {
    if (!worker || !candidates.value[index]) return;
    if (
      index === selected.value &&
      repair === repaired.value &&
      preview.value &&
      !previewBusy.value
    )
      return;
    selected.value = index;
    repaired.value = repair;
    previewBusy.value = true;
    const request: ScreenshotRequest = { type: "preview", index, repair };
    worker.postMessage(request);
  }

  function stepCandidate(delta: number) {
    const n = candidates.value.length;
    if (!n) return;
    const base = Math.max(0, selected.value);
    requestPreview((((base + delta) % n) + n) % n, repaired.value);
  }

  function setRepairMode(repair: boolean) {
    if (selected.value >= 0) requestPreview(selected.value, repair);
  }

  function refineSelected() {
    if (!worker || busy.value || !candidates.value.length) return;
    const target = candidates.value[selected.value] ? selected.value : 0;
    error.value = "";
    busy.value = true;
    refineBusy.value = true;
    progress.value = 0;
    stage.value = "定向精修中";
    detail.value = "";
    const request: ScreenshotRequest = {
      type: "refine",
      index: target,
      options: { span: Math.max(0, Math.min(24, Math.round(refineSpan.value || 0))) },
    };
    worker.postMessage(request);
  }

  function goBackBatch() {
    const prev = batchHistory.value[batchHistory.value.length - 1];
    if (!worker || busy.value || prev === undefined) return;
    worker.postMessage({ type: "batch", index: prev });
  }

  function downloadPreview(canvas: HTMLCanvasElement | null) {
    if (!preview.value || !canvas) return;
    const width = preview.value.width,
      height = preview.value.height,
      variant = repaired.value ? "插值候选" : "白色补点候选";
    canvas.toBlob((blob) => {
      if (!blob) {
        error.value = "本地 PNG 编码失败";
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `gilbert-${width}x${height}-${variant}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  function apply() {
    if (preview.value) onApply(preview.value);
  }

  return {
    useScale,
    useCrop,
    manualTarget,
    targetWidth,
    targetHeight,
    fixedPadding,
    maxPadding,
    margin,
    rounds,
    padding,
    refineSpan,
    busy,
    refineBusy,
    previewBusy,
    active,
    dirty,
    progress,
    stage,
    detail,
    error,
    candidates,
    thumbs,
    canGoBack,
    preview,
    selected,
    repaired,
    start,
    stop,
    requestPreview,
    stepCandidate,
    setRepairMode,
    refineSelected,
    goBackBatch,
    downloadPreview,
    apply,
  };
}
