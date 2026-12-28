import { computed, onScopeDispose, ref, shallowRef } from "vue";
import { useToast } from "@/composables/useToast";
import { createEngine, type Engine } from "@/tools/GilbertObfuscator/engine";
import initWasm from "@/tools/GilbertObfuscator/gilbert.wasm?init";
import { useAutoSearch } from "./useAutoSearch";

type State = { data: ImageData; round: number; recovered: boolean; score: number | null };
type Point = { round: number; score: number };
const MAX_UNDO_BYTES = 80 * 1024 * 1024;
const nextPaint = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

export function useGilbertEditor() {
  const toast = useToast();
  const imageData = shallowRef<ImageData | null>(null);
  const original = shallowRef<ImageData | null>(null);
  const display = shallowRef<ImageData | null>(null);
  const previousDisplay = shallowRef<ImageData | null>(null);
  function show(data: ImageData) {
    if (data === display.value) return;
    previousDisplay.value = display.value;
    display.value = data;
  }
  const filename = ref("");
  const processing = ref(false);
  const round = ref(0);
  const recovered = ref(false);
  const lastDuration = ref<number | null>(null);
  const score = ref<number | null>(null);
  const previewStep = ref(0);
  const trace = ref<Point[]>([]);
  const undoList = shallowRef<State[]>([]);
  const redoList = shallowRef<State[]>([]);
  let disposed = false;
  let engine: Engine | undefined;
  onScopeDispose(() => {
    disposed = true;
    engine = undefined;
  });
  async function prepare(data: ImageData) {
    if (engine?.width !== data.width || engine.height !== data.height) {
      const instance = await initWasm();
      if (disposed) throw new Error("工作区已关闭");
      engine = createEngine(instance, data.width, data.height);
    }
    engine.prepare(data);
    return engine;
  }
  const auto = useAutoSearch({
    imageData,
    prepare,
    nextPaint,
    lastDuration,
    renderCanvas: show,
    onCandidate(position, difference) {
      previewStep.value = position;
      trace.value.push({ round: round.value + position, score: difference });
    },
    onError: (message) => toast.error(message),
  });
  const busy = computed(() => processing.value || auto.autoRunning.value);
  const activeRound = computed(
    () => round.value + (auto.autoRunning.value ? previewStep.value : 0),
  );
  const difference = computed(() => (auto.autoRunning.value ? auto.autoScore.value : score.value));

  function capture(): State | undefined {
    if (!imageData.value) return;
    return {
      data: imageData.value,
      round: round.value,
      recovered: recovered.value,
      score: score.value,
    };
  }
  function remember(state: State) {
    const list = [...undoList.value, state].slice(-12);
    let total = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      total += list[i].data.data.byteLength;
      if (total > MAX_UNDO_BYTES) {
        list.splice(0, i + 1);
        break;
      }
    }
    undoList.value = list;
    redoList.value = [];
  }
  function setState(state: State) {
    auto.resetSearch();
    trace.value = [];
    lastDuration.value = null;
    show(state.data);
    imageData.value = state.data;
    round.value = state.round;
    recovered.value = state.recovered;
    score.value = state.score;
  }
  function moveHistory(forward: boolean) {
    if (busy.value) return;
    const from = forward ? redoList : undoList;
    const to = forward ? undoList : redoList;
    const target = from.value[from.value.length - 1],
      previous = capture();
    if (!target || !previous) return;
    to.value = [...to.value, previous];
    from.value = from.value.slice(0, -1);
    setState(target);
  }
  function open(data: ImageData, name: string) {
    if (busy.value) return;
    original.value = data;
    filename.value = name;
    undoList.value = [];
    redoList.value = [];
    engine = undefined;
    setState({ data, round: 0, recovered: false, score: null });
    previousDisplay.value = null;
  }
  function reset() {
    const previous = capture();
    if (busy.value || !original.value || !previous) return;
    remember(previous);
    setState({ data: original.value, round: 0, recovered: false, score: null });
  }
  function applyScreenshot(data: ImageData) {
    const previous = capture();
    if (busy.value || !previous) return;
    remember(previous);
    setState({ data, round: 0, recovered: true, score: null });
  }
  async function shift(step: number) {
    const previous = capture();
    if (!previous || busy.value || !Number.isInteger(step) || step === 0) return;
    processing.value = true;
    const start = performance.now();
    try {
      await nextPaint();
      const kernel = await prepare(previous.data);
      if (disposed) return;
      const data = kernel.render(step);
      const before = previous.score ?? kernel.score(0);
      const after = kernel.score(step);
      remember({ ...previous, score: before });
      setState({ ...previous, data, round: previous.round + step, score: after });
      trace.value = [
        { round: previous.round, score: before },
        { round: round.value, score: after },
      ];
      lastDuration.value = Math.round(performance.now() - start);
    } catch (err) {
      if (!disposed) toast.error(err instanceof Error ? err.message : "图片置换失败");
    } finally {
      processing.value = false;
    }
  }
  function find() {
    if (!imageData.value || busy.value) return;
    trace.value = [];
    previewStep.value = 0;
    return auto.autoFind();
  }
  function accept() {
    const previous = capture();
    if (!previous || !auto.autoPaused.value) return;
    remember(previous);
    round.value += previewStep.value;
    score.value = auto.autoScore.value;
    auto.endAutoSearch();
    display.value = imageData.value;
  }
  return {
    imageData,
    original,
    display,
    previousDisplay,
    filename,
    processing,
    busy,
    activeRound,
    recovered,
    lastDuration,
    difference,
    trace,
    canUndo: computed(() => undoList.value.length > 0),
    canRedo: computed(() => redoList.value.length > 0),
    open,
    shift,
    reset,
    moveHistory,
    applyScreenshot,
    find,
    accept,
    auto,
  };
}
