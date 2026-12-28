import { computed, type Ref, ref, watch } from "vue";

type Size = { width: number; height: number };
type Point = { x: number; y: number };

const clamp = (value: number, max: number) => Math.max(-max, Math.min(max, value));

export function useImageViewport(
  image: () => Size | null,
  stage: { width: Ref<number>; height: Ref<number> },
) {
  const manual = ref<number | null>(null);
  const offset = ref<Point>({ x: 0, y: 0 });
  const drag = ref<{ id: number; x: number; y: number } | null>(null);
  const width = stage.width;
  const height = stage.height;
  function fit(size: Size) {
    return width.value && height.value
      ? Math.min(width.value / size.width, height.value / size.height)
      : 1;
  }
  const fitted = computed(() => {
    const current = image();
    return current ? fit(current) : 1;
  });
  const scale = computed(() => manual.value ?? fitted.value);
  const minScale = computed(() => Math.min(0.125, fitted.value / 2));
  const maxScale = computed(() => Math.max(16, fitted.value * 2));
  const limit = computed(() => {
    const current = image();
    return {
      x: Math.max(0, ((current?.width ?? 0) * scale.value - width.value) / 2),
      y: Math.max(0, ((current?.height ?? 0) * scale.value - height.value) / 2),
    };
  });
  const pannable = computed(() => limit.value.x > 0.01 || limit.value.y > 0.01);
  function move(x: number, y: number) {
    offset.value = { x: clamp(x, limit.value.x), y: clamp(y, limit.value.y) };
  }
  function reset(value: 1 | null = null) {
    manual.value = value;
    drag.value = null;
    move(0, 0);
  }
  watch([() => image()?.width, () => image()?.height], () => reset());
  watch(limit, () => move(offset.value.x, offset.value.y));

  function zoom(direction: 1 | -1) {
    const previous = scale.value;
    const next = previous * Math.SQRT2 ** direction;
    manual.value = Math.min(maxScale.value, Math.max(minScale.value, next));
    const ratio = scale.value / previous;
    move(offset.value.x * ratio, offset.value.y * ratio);
  }
  function startPan(event: PointerEvent) {
    if (!pannable.value || !event.isPrimary || event.button !== 0) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    drag.value = {
      id: event.pointerId,
      x: event.clientX - offset.value.x,
      y: event.clientY - offset.value.y,
    };
  }
  function pan(event: PointerEvent) {
    const start = drag.value;
    if (start?.id === event.pointerId) move(event.clientX - start.x, event.clientY - start.y);
  }
  function stopPan(event: PointerEvent) {
    if (drag.value?.id === event.pointerId) drag.value = null;
  }
  function nudge(x: number, y: number) {
    move(offset.value.x + x, offset.value.y + y);
  }
  function canvasStyle(size: Size) {
    // 对比图与当前图各自等比适应同一画框，再共享相对放大倍数和画面中心。
    const factor = size === image() ? scale.value : (fit(size) / fitted.value) * scale.value;
    const w = size.width * factor;
    const h = size.height * factor;
    const x = (width.value - w) / 2 + clamp(offset.value.x, Math.max(0, (w - width.value) / 2));
    const y = (height.value - h) / 2 + clamp(offset.value.y, Math.max(0, (h - height.value) / 2));
    return {
      width: `${w}px`,
      height: `${h}px`,
      transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)`,
      imageRendering: factor > 1 ? ("pixelated" as const) : ("auto" as const),
    };
  }

  return {
    scale,
    manual,
    minScale,
    maxScale,
    pannable,
    drag,
    reset,
    zoom,
    startPan,
    pan,
    stopPan,
    nudge,
    canvasStyle,
  };
}
