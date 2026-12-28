import { computed, onScopeDispose, type Ref, ref, shallowRef, toRaw, watch } from "vue";
import type { ScreenshotRequest, ScreenshotResponse } from "../screenshot.worker";
import {
  type Candidate,
  DEFAULT_REFINE_SPAN,
  type Frame,
  type Padding,
  type RecoveryOptions,
  type RefineOptions,
  type Region,
} from "../screenshotRecovery";

type Point = Pick<Region, "x" | "y">;
type BatchSnapshot = {
  batch: number;
  candidates: Candidate[];
  thumbs: (Frame | null)[];
  index: number;
  repair: boolean;
};

/** 全图没有可平移的余量，直接拖动即可首次框选。 */
export function dragRegion(
  image: Pick<Frame, "width" | "height">,
  region: Region,
  start: Point,
  end: Point,
): Region {
  const { x, y, width, height } = region;
  const movable = width < image.width || height < image.height;
  if (movable && start.x >= x && start.x <= x + width && start.y >= y && start.y <= y + height) {
    return {
      x: Math.max(0, Math.min(image.width - width, x + end.x - start.x)),
      y: Math.max(0, Math.min(image.height - height, y + end.y - start.y)),
      width,
      height,
    };
  }
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  };
}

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
    refineMode = ref<NonNullable<RefineOptions["mode"]>>("scale"),
    refineSpan = ref(DEFAULT_REFINE_SPAN);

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
    batchHistory = ref<BatchSnapshot[]>([]);

  let worker: Worker | undefined,
    searchOptions: RecoveryOptions | undefined,
    currentBatch = 0;
  const active = computed(() => busy.value),
    canGoBack = computed(() => batchHistory.value.length > 0);

  function stop(clear = false) {
    worker?.terminate();
    worker = undefined;
    busy.value = false;
    refineBusy.value = false;
    if (previewBusy.value) preview.value = null;
    previewBusy.value = false;
    detail.value = "";
    if (clear) {
      searchOptions = undefined;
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
      } else {
        batchHistory.value.push({
          batch: currentBatch,
          candidates: candidates.value,
          thumbs: thumbs.value,
          index: selected.value,
          repair: repaired.value,
        });
        if (batchHistory.value.length > 7) batchHistory.value.shift();
      }
      currentBatch = msg.batch;
      candidates.value = msg.candidates;
      thumbs.value = [...msg.thumbs];
      busy.value = false;
      refineBusy.value = false;
      preview.value = null;
      previewBusy.value = false;
      progress.value = 100;
      stage.value = msg.candidates[0]?.likely
        ? "找到较可信候选，候选图片已自动展示"
        : msg.kind === "refine"
          ? `定向精修完成，共 ${msg.candidates.length} 项候选`
          : "未达到自动判定线，可直接看图挑选有轮廓的方向做定向精修";
      if (msg.candidates.length) requestPreview(0, false);
      else selected.value = -1;
    } else if (msg.type === "thumb") {
      if (msg.batch === currentBatch && msg.index >= 0) thumbs.value[msg.index] = msg.image;
    } else if (msg.type === "preview") {
      if (
        msg.batch !== currentBatch ||
        msg.index !== selected.value ||
        !!msg.repair !== repaired.value
      )
        return;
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
    error.value = "";
    let options: RecoveryOptions;
    try {
      if (!validRegion(currentRegion)) throw new Error("有效范围超出图片边界或宽高无效");
      options = buildOptions(currentRegion);
      if (
        options.target &&
        (!validSize(options.target.width) ||
          !validSize(options.target.height) ||
          options.target.width * options.target.height > 10_000_000)
      )
        throw new Error("指定原始宽高须在 2–6000 之间且不超过 1000 万像素");
    } catch (e) {
      error.value = e instanceof Error ? e.message : "参数无效";
      return;
    }

    stop(true);
    const instance = ensureWorker();
    searchOptions = options;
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

  // 停止精修会终止线程。再次操作时按这批候选原来的框选和参数恢复，不读取已改动的表单。
  function restoreBatch() {
    if (!searchOptions) return;
    const bytes = worker ? undefined : original.data.slice();
    const instance = worker ?? ensureWorker();
    const request: ScreenshotRequest = {
      type: "restore",
      batch: currentBatch,
      candidates: toRaw(candidates.value),
      missingThumbs: thumbs.value.flatMap((thumb, i) => (thumb ? [] : [i])),
    };
    if (bytes) request.source = { image: { ...original, data: bytes }, options: searchOptions };
    instance.postMessage(request, bytes ? [bytes.buffer] : []);
    return instance;
  }

  function requestPreview(index: number, repair = false) {
    if (busy.value || !candidates.value[index]) return;
    if (
      index === selected.value &&
      repair === repaired.value &&
      preview.value &&
      !previewBusy.value
    )
      return;
    const instance = worker ?? restoreBatch();
    if (!instance) return;
    selected.value = index;
    repaired.value = repair;
    previewBusy.value = true;
    const request: ScreenshotRequest = { type: "preview", index, repair };
    instance.postMessage(request);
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
    if (busy.value || !candidates.value.length) return;
    const instance = worker ?? restoreBatch();
    if (!instance) return;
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
      options: {
        mode: refineMode.value,
        span: Math.max(0, Math.min(24, Math.round(refineSpan.value || 0))),
      },
    };
    instance.postMessage(request);
  }

  function goBackBatch() {
    if (busy.value) return;
    const prev = batchHistory.value.pop();
    if (!prev) return;
    currentBatch = prev.batch;
    candidates.value = prev.candidates;
    thumbs.value = prev.thumbs;
    error.value = "";
    stage.value = "已返回上一批候选";
    preview.value = null;
    restoreBatch();
    requestPreview(prev.index, prev.repair);
  }

  function downloadPreview(canvas: HTMLCanvasElement | null) {
    if (!preview.value || previewBusy.value || busy.value || !canvas) return;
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
    if (preview.value && !previewBusy.value && !busy.value) onApply(preview.value);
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
    refineMode,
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
