import { computed, onScopeDispose, type Ref, ref, shallowRef, toRaw, watch } from "vue";
import type { ScreenshotRequest, ScreenshotResponse } from "../screenshot.worker";
import {
  type Candidate,
  candidateRankingScore,
  comparisonAxis,
  DEFAULT_RATIO_RANGE,
  DEFAULT_REFINE_SPAN,
  type Frame,
  type Padding,
  type RecoveryOptions,
  type Region,
  TOP_CANDIDATES,
} from "../screenshotRecovery";
import { type PreviewTarget, useScreenshotPreviews } from "./useScreenshotPreviews";

type Point = Pick<Region, "x" | "y">;

type BatchReference = { target: PreviewTarget; image: ImageData | null };
type BatchSnapshot = {
  batch: number;
  candidates: Candidate[];
  thumbs: (Frame | null)[];
  index: number;
  repair: boolean;
  expanded: boolean;
  reference: PreviewTarget | null;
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
    refineMode = ref<"ratio" | "edges" | "comparison">("ratio"),
    adjustEdges = ref(true),
    refineRange = ref({ ...DEFAULT_RATIO_RANGE }),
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
    expanded = ref(false),
    repaired = ref(false),
    batchHistory = ref<BatchSnapshot[]>([]);

  let worker: Worker | undefined,
    searchOptions: RecoveryOptions | undefined,
    currentBatch = 0,
    batchSerial = 0,
    previewKey = "";
  const refineReference = shallowRef<BatchReference | null>(null);
  let pendingReference: BatchReference | null = null;
  let pendingDirectionReference: BatchReference | null = null;
  const carriedDirection = shallowRef<BatchReference | null>(null);
  const comparisonMode = ref(false);
  const previews = useScreenshotPreviews((request) => {
    (worker ?? restoreBatch())?.postMessage(request);
  });
  const active = computed(() => busy.value),
    canGoBack = computed(() => batchHistory.value.length > 0);
  const hasLevels = computed(() => candidates.value.some((c) => c.dimensionFactor !== undefined));
  const canSwitch = computed(() => hasLevels.value || candidates.value.length > TOP_CANDIDATES);
  // 界面只切换索引列表，Worker 的候选、缩略图与历史记录始终共用原始索引。
  const visibleIndices = computed(() => {
    const list = candidates.value;
    const indices = list.map((_, i) => i);
    if (!expanded.value) {
      if (list.some((c) => c.globalRank !== undefined))
        return indices
          .filter((i) => list[i].globalRank !== undefined)
          .sort((a, b) => (list[a].globalRank ?? Infinity) - (list[b].globalRank ?? Infinity))
          .slice(0, TOP_CANDIDATES);
      return indices
        .sort((a, b) => candidateRankingScore(list[a]) - candidateRankingScore(list[b]) || a - b)
        .slice(0, TOP_CANDIDATES);
    }
    if (!hasLevels.value)
      return indices.sort(
        (a, b) => candidateRankingScore(list[a]) - candidateRankingScore(list[b]) || a - b,
      );
    return indices
      .filter((i) => list[i].levelBest)
      .sort((a, b) => (list[a].dimensionFactor ?? 0) - (list[b].dimensionFactor ?? 0));
  });
  const visiblePosition = computed(() => visibleIndices.value.indexOf(selected.value));

  const canCompare = computed(() => !!refineReference.value && selected.value >= 0);
  const comparisonLabel = "精修基准";
  const directionError = computed(() => {
    if (!refineReference.value || !comparisonMode.value) return "请先打开精修基准对比";
    const current = candidates.value[selected.value];
    if (!current || !searchOptions) return "当前没有候选";
    if (!directionReference.value)
      return comparisonAxis(current.plan, refineReference.value.target.plan, searchOptions.region)
        .error;
    if (previewBusy.value || !preview.value || !previews.comparisonImage.value)
      return "等待两张预览完成";
    return "";
  });
  const canCompareDirection = computed(() => !directionError.value && !busy.value);

  function validDirection(plan: Candidate["plan"] | undefined, reference = refineReference.value) {
    return (
      !!plan &&
      !!reference &&
      !!searchOptions &&
      !comparisonAxis(plan, reference.target.plan, searchOptions.region).error
    );
  }
  // 比较图始终是本轮精修起点。只有自动选中几何不变时，才单独沿用
  // 已验证方向的另一端；手动换图即失效。
  const directionReference = computed(() => {
    const plan = candidates.value[selected.value]?.plan;
    if (validDirection(plan)) return refineReference.value;
    if (carriedDirection.value && validDirection(plan, carriedDirection.value))
      return carriedDirection.value;
    return null;
  });
  const directionAlternative = computed(() =>
    comparisonMode.value
      ? visibleIndices.value.find(
          (index) => index !== selected.value && validDirection(candidates.value[index]?.plan),
        )
      : undefined,
  );
  const canChooseDirection = computed(
    () =>
      !busy.value &&
      comparisonMode.value &&
      (directionReference.value !== null || directionAlternative.value !== undefined),
  );
  const directionHint = computed(() => {
    if (!comparisonMode.value) return "";
    if (directionReference.value) {
      if (directionReference.value === carriedDirection.value)
        return "本轮最优与起点相同；继续沿用上次确认的方向，比较图仍为本轮起点。";
      return directionError.value;
    }
    return directionAlternative.value === undefined
      ? "当前列表没有不同几何且同轮次的候选，请切换筛选或扩大普通精修范围。"
      : `${directionError.value}；点按对比方向将选取一张可比较候选，核对后开始精修。`;
  });

  function chooseDirectionMode() {
    if (!canChooseDirection.value) return;
    if (!directionReference.value) {
      const alternate = directionAlternative.value;
      if (alternate === undefined) return;
      requestPreview(alternate, repaired.value);
    }
    refineMode.value = "comparison";
  }

  function previewTarget(index: number, repair = repaired.value): PreviewTarget | null {
    const candidate = candidates.value[index];
    if (!candidate || !searchOptions) return null;
    return {
      key: [batchSerial, index, repair ? 1 : 0].join(":"),
      plan: toRaw(candidate.plan),
      region: searchOptions.region,
      repair,
    };
  }

  function captureReference(): BatchReference | null {
    const target = previewTarget(selected.value);
    if (!target) return null;
    const image = target.key === previewKey ? preview.value : (previews.get(target.key) ?? null);
    return { target, image };
  }

  function warmNeighbors() {
    const position = visiblePosition.value;
    if (busy.value || previewBusy.value || position < 0) return;
    const targets = [visibleIndices.value[position + 1], visibleIndices.value[position - 1]]
      .map((index) => (index === undefined ? null : previewTarget(index)))
      .filter((target) => target !== null);
    previews.warm(targets);
  }

  function refreshComparison() {
    if (busy.value || !comparisonMode.value || !canCompare.value) {
      previews.compare(null);
      return;
    }
    previews.compare(refineReference.value?.target ?? null, refineReference.value?.image);
  }

  function toggleComparison() {
    if (canCompare.value) comparisonMode.value = !comparisonMode.value;
  }

  watch([comparisonMode, refineReference, busy, canCompare], refreshComparison);
  watch(visibleIndices, warmNeighbors);

  function finishPreview(key: string, image: ImageData) {
    previewKey = key;
    preview.value = image;
    previewBusy.value = false;
    warmNeighbors();
  }

  function stop(clear = false) {
    worker?.terminate();
    worker = undefined;
    pendingReference = null;
    pendingDirectionReference = null;
    previews.reset();
    busy.value = false;
    refineBusy.value = false;
    if (previewBusy.value) preview.value = null;
    previewBusy.value = false;
    detail.value = "";
    if (clear) {
      searchOptions = undefined;
      refineReference.value = null;
      carriedDirection.value = null;
      comparisonMode.value = false;
      previewKey = "";
      candidates.value = [];
      thumbs.value = [];
      batchHistory.value = [];
      preview.value = null;
      selected.value = -1;
      expanded.value = false;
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
        refineReference.value = null;
        carriedDirection.value = null;
        comparisonMode.value = false;
      } else {
        batchHistory.value.push({
          reference: refineReference.value?.target ?? null,
          batch: currentBatch,
          candidates: candidates.value,
          thumbs: thumbs.value,
          index: selected.value,
          repair: repaired.value,
          expanded: expanded.value,
        });
        if (batchHistory.value.length > 7) batchHistory.value.shift();
        refineReference.value = pendingReference;
        carriedDirection.value = null;
        pendingReference = null;
      }
      currentBatch = msg.batch;
      batchSerial++;
      previews.reset();
      previewKey = "";
      expanded.value = false;
      candidates.value = msg.candidates;
      thumbs.value = [...msg.thumbs];
      busy.value = false;
      refineBusy.value = false;
      preview.value = null;
      previewBusy.value = false;
      progress.value = 100;
      const top = visibleIndices.value[0] ?? 0;
      stage.value = msg.candidates[top]?.likely
        ? "找到较可信候选，候选图片已自动展示"
        : msg.kind === "refine"
          ? hasLevels.value
            ? `定向精修完成，已比较 ${msg.candidates.filter((c) => c.levelBest).length} 档倍率`
            : `定向精修完成，共 ${msg.candidates.length} 项候选`
          : "未达到自动判定线，可直接看图挑选有轮廓的方向做定向精修";
      if (msg.candidates.length) {
        const preferred = msg.candidates.findIndex((c) => c.preferred);
        const nextIndex =
          msg.candidates.some((c) => c.globalRank) || preferred < 0 ? top : preferred;
        const plan = msg.candidates[nextIndex]?.plan;
        // 比较基准不变；若方向精修的最优回到本轮起点，
        // 单独保留此前经确认的有效方向，不用相同图推造新方向。
        if (
          pendingDirectionReference &&
          plan &&
          refineReference.value &&
          plan.round === refineReference.value.target.plan.round &&
          !validDirection(plan) &&
          validDirection(plan, pendingDirectionReference)
        ) {
          carriedDirection.value = { target: pendingDirectionReference.target, image: null };
        }
        requestPreview(nextIndex, false, true);
      } else selected.value = -1;
      pendingDirectionReference = null;
    } else if (msg.type === "thumb") {
      if (msg.batch === currentBatch && msg.index >= 0) thumbs.value[msg.index] = msg.image;
    } else if (msg.type === "preview") {
      if (
        msg.batch !== currentBatch ||
        msg.index !== selected.value ||
        !!msg.repair !== repaired.value
      )
        return;
      const target = previewTarget(msg.index);
      if (!target) return;
      const image = new ImageData(msg.image.data, msg.image.width, msg.image.height);
      previews.put(target.key, image);
      finishPreview(target.key, image);
    } else if (msg.type === "background-preview") {
      const image = msg.image
        ? new ImageData(msg.image.data, msg.image.width, msg.image.height)
        : null;
      if (msg.purpose === "compare") {
        previews.finishComparison(msg.id, msg.key, image);
      } else if (
        previews.finishWarm(msg.id, msg.key, image) &&
        previewBusy.value &&
        previewTarget(selected.value)?.key === msg.key
      ) {
        if (image) finishPreview(msg.key, image);
        else postForegroundPreview(selected.value, repaired.value);
      }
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
    if (refineMode.value === "comparison") refineMode.value = "ratio";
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
      missingThumbs: candidates.value[0]?.dimensionFactor
        ? []
        : thumbs.value.flatMap((thumb, i) => (thumb ? [] : [i])),
    };
    if (bytes) request.source = { image: { ...original, data: bytes }, options: searchOptions };
    instance.postMessage(request, bytes ? [bytes.buffer] : []);
    return instance;
  }

  function requestThumb(index: number) {
    if (busy.value || thumbs.value[index] || !candidates.value[index]?.dimensionFactor) return;
    const instance = worker ?? restoreBatch();
    const request: ScreenshotRequest = { type: "thumb", index, batch: currentBatch };
    instance?.postMessage(request);
  }

  function requestPreview(index: number, repair = false, automatic = false) {
    if (busy.value || !candidates.value[index]) return;
    if (!automatic && index !== selected.value) carriedDirection.value = null;
    if (
      index === selected.value &&
      repair === repaired.value &&
      preview.value &&
      !previewBusy.value
    )
      return;
    const target = previewTarget(index, repair);
    if (!target) return;
    previews.haltWarm();
    selected.value = index;
    repaired.value = repair;
    const image = previews.get(target.key);
    if (image) {
      finishPreview(target.key, image);
    } else {
      previewBusy.value = true;
      if (!previews.isWarming(target.key)) postForegroundPreview(index, repair);
    }
  }

  function postForegroundPreview(index: number, repair: boolean) {
    const instance = worker ?? restoreBatch();
    const request: ScreenshotRequest = { type: "preview", index, repair };
    instance?.postMessage(request);
  }

  function stepCandidate(delta: number) {
    const n = visibleIndices.value.length;
    if (!n) return;
    const base = Math.max(0, visiblePosition.value);
    requestPreview(visibleIndices.value[(((base + delta) % n) + n) % n], repaired.value);
  }

  function setExpanded(value: boolean) {
    if (busy.value || expanded.value === value || !canSwitch.value) return;
    const factor = candidates.value[selected.value]?.dimensionFactor;
    expanded.value = value;
    const indices = visibleIndices.value;
    if (visiblePosition.value >= 0 || !indices.length) return;
    const sameLevel = indices.find((i) => candidates.value[i].dimensionFactor === factor);
    requestPreview(sameLevel ?? indices[0], repaired.value);
  }

  function setRepairMode(repair: boolean) {
    if (selected.value >= 0) requestPreview(selected.value, repair);
  }

  function refineSelected() {
    if (busy.value || !candidates.value.length) return;
    if (refineMode.value === "comparison" && directionError.value) {
      error.value = directionError.value;
      return;
    }
    const instance = worker ?? restoreBatch();
    if (!instance) return;
    const target = selected.value;
    pendingReference = captureReference();
    if (!pendingReference || !candidates.value[target]) return;
    pendingDirectionReference = refineMode.value === "comparison" ? directionReference.value : null;
    error.value = "";
    previews.haltWarm();
    busy.value = true;
    refineBusy.value = true;
    progress.value = 0;
    stage.value = "定向精修中";
    detail.value = "";
    const request: ScreenshotRequest = {
      type: "refine",
      index: target,
      options:
        refineMode.value === "ratio"
          ? { mode: "ratio", range: { ...refineRange.value }, adjustEdges: adjustEdges.value }
          : {
              mode: refineMode.value,
              span: Math.max(0, Math.min(24, Math.round(refineSpan.value || 0))),
              ...(refineMode.value === "comparison" && pendingDirectionReference
                ? { reference: pendingDirectionReference.target.plan }
                : {}),
            },
    };
    instance.postMessage(request);
  }

  function goBackBatch() {
    if (busy.value) return;
    const prev = batchHistory.value.pop();
    if (!prev) return;
    currentBatch = prev.batch;
    batchSerial++;
    previews.reset();
    previewKey = "";
    refineReference.value = prev.reference ? { target: toRaw(prev.reference), image: null } : null;
    carriedDirection.value = null;
    if (!refineReference.value) comparisonMode.value = false;
    expanded.value = prev.expanded;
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
    adjustEdges,
    refineRange,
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
    expanded,
    hasLevels,
    canSwitch,
    visibleIndices,
    visiblePosition,
    setExpanded,
    thumbs,
    canGoBack,
    preview,
    selected,
    repaired,
    start,
    stop,
    requestPreview,
    requestThumb,
    stepCandidate,
    setRepairMode,
    canCompare,
    canCompareDirection,
    canChooseDirection,
    chooseDirectionMode,
    directionHint,
    directionError,
    comparisonMode,
    comparisonLabel,
    comparisonImage: previews.comparisonImage,
    comparisonBusy: previews.comparisonBusy,
    comparisonError: previews.comparisonError,
    toggleComparison,
    refineSelected,
    goBackBatch,
    downloadPreview,
    apply,
  };
}
