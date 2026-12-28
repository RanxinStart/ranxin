import { onScopeDispose, type Ref, ref } from "vue";
import { type Engine, MAX_AUTO_ROUNDS, search } from "../engine";

/** 搜寻只预览候选，保留输入给后续裁剪搜寻，直到用户确认才替换。 */
export function useAutoSearch(options: {
  imageData: Ref<ImageData | null>;
  prepare: (data: ImageData) => Promise<Engine>;
  renderCanvas: (data: ImageData) => void;
  nextPaint: () => Promise<void>;
  lastDuration: Ref<number | null>;
  onError: (message: string) => void;
  onCandidate?: (round: number, score: number) => void;
}) {
  const autoRunning = ref(false);
  const autoPaused = ref(false);
  const checkedCount = ref(0);
  const autoMessage = ref("");
  const autoScore = ref<number | null>(null);
  const autoSignature = ref("");
  let preview: ImageData | undefined;
  let session: { engine: Engine; steps: ReturnType<typeof search> } | undefined;
  let skipInitial = false;
  let baseRound = 0;
  let previewRound = 0;
  let cancelled = false;
  let disposed = false;

  function clearPreview() {
    session = undefined;
    preview = undefined;
    autoPaused.value = false;
    autoRunning.value = false;
  }

  onScopeDispose(() => {
    disposed = true;
    cancelled = true;
    clearPreview();
  });

  function resetSearch() {
    autoMessage.value = "";
    autoSignature.value = "";
    autoScore.value = null;
    skipInitial = false;
  }

  function restoreInput() {
    if (cancelled)
      autoMessage.value = `已停止寻找，已恢复输入图片（检查了 ${checkedCount.value} 个候选）`;
    autoScore.value = null;
    autoSignature.value = "";
    clearPreview();
    if (options.imageData.value) options.renderCanvas(options.imageData.value);
  }

  async function run() {
    const input = preview ?? options.imageData.value;
    if (!input || disposed) return;
    const t0 = performance.now();
    autoRunning.value = true;
    autoPaused.value = false;
    cancelled = false;
    autoMessage.value = "";
    try {
      await options.nextPaint();
      if (cancelled) return;
      if (!session) {
        const engine = await options.prepare(input);
        if (cancelled) return;
        session = { engine, steps: search(engine, skipInitial) };
        skipInitial = false;
      }
      while (!cancelled) {
        const step = session.steps.next();
        if (step.done) {
          autoMessage.value = `已检查 ${checkedCount.value} 个候选，未确认正常，已恢复输入图片`;
          return;
        }
        const { position, score, found, checked, more } = step.value;
        checkedCount.value = checked;
        autoScore.value = score;
        previewRound = baseRound + position;
        options.onCandidate?.(previewRound, score);
        preview = session.engine.render(position);
        autoSignature.value = Array.from(preview.data.slice(0, 8))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
        options.renderCanvas(preview);
        if (found) {
          autoPaused.value = true;
          autoMessage.value =
            position === 0
              ? "当前图片疑似正常，请确认还原结果"
              : `${position < 0 ? "解混淆" : "混淆"} ${Math.abs(position)} 轮后疑似正常，请确认还原结果`;
          // 末轮仍有另一方向的候选时，先看完这一轮再重开预算。
          if (!more && Math.abs(position) >= MAX_AUTO_ROUNDS) session = undefined;
          return;
        }
        await options.nextPaint();
      }
    } catch (err) {
      if (!disposed) options.onError(err instanceof Error ? err.message : "自动寻找失败");
    } finally {
      if (!disposed && !autoPaused.value) restoreInput();
      options.lastDuration.value = Math.round(performance.now() - t0);
    }
  }

  function autoFind() {
    if (autoRunning.value) return;
    baseRound = 0;
    previewRound = 0;
    checkedCount.value = 0;
    autoScore.value = null;
    autoSignature.value = "";
    return run();
  }

  function continueAutoSearch() {
    if (!autoPaused.value) return;
    if (!session) {
      baseRound = previewRound;
      skipInitial = true;
      checkedCount.value = 0;
    }
    return run();
  }

  function cancelAutoSearch() {
    cancelled = true;
    if (autoPaused.value) restoreInput();
  }

  function endAutoSearch() {
    if (!autoPaused.value || !preview) return;
    options.imageData.value = preview;
    clearPreview();
    skipInitial = true;
    autoMessage.value = `还原成功（已检查 ${checkedCount.value} 个候选）`;
  }

  return {
    autoRunning,
    autoPaused,
    checkedCount,
    autoMessage,
    autoScore,
    autoSignature,
    resetSearch,
    autoFind,
    continueAutoSearch,
    cancelAutoSearch,
    endAutoSearch,
  };
}
