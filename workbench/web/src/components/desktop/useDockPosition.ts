import { useElementSize, useStorage, useWindowSize } from "@vueuse/core";
import { computed, type Ref, ref } from "vue";

type Position = { x: number; y: number };
type Drag = { id: number; clientX: number; clientY: number; start: Position };
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export function useDockPosition(element: Ref<HTMLElement | undefined>) {
  const screen = useWindowSize();
  const size = useElementSize(element, undefined, { box: "border-box" });
  const saved = useStorage<Position | null>("ranxin:v5:dock:1", null, undefined, {
    serializer: {
      read(text) {
        try {
          const p = JSON.parse(text);
          if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) return { x: p.x, y: p.y };
        } catch {}
        return null;
      },
      write: JSON.stringify,
    },
  });
  const drag = ref<Drag>();
  const temporary = ref<Position>();
  const dragging = computed(() => !!drag.value);
  function limit(x: number, y: number): Position {
    const w = size.width.value,
      h = size.height.value;
    const handle = Math.min(48, w);
    return {
      x: clamp(x, handle - w, screen.width.value - handle),
      y: clamp(y, Math.min(38, h) - h, screen.height.value - Math.min(38, h)),
    };
  }
  const pos = computed(() => {
    const w = screen.width.value,
      h = screen.height.value;
    if (temporary.value) return limit(temporary.value.x, temporary.value.y);
    if (!saved.value)
      return { x: (w - size.width.value) / 2, y: h - size.height.value - (w < 820 ? 4 : 10) };
    return limit(
      saved.value.x * w - size.width.value / 2,
      saved.value.y * h - size.height.value / 2,
    );
  });
  const dockStyle = computed(() =>
    size.width.value
      ? { left: Math.round(pos.value.x) + "px", top: Math.round(pos.value.y) + "px" }
      : undefined,
  );
  const clipped = computed(
    () =>
      !!size.width.value &&
      (pos.value.x < 0 ||
        pos.value.y < 0 ||
        pos.value.x + size.width.value > screen.width.value ||
        pos.value.y + size.height.value > screen.height.value),
  );
  const restoreStyle = computed(() => ({
    left: clamp(pos.value.x + size.width.value / 2 - 52, 6, screen.width.value - 110) + "px",
    top:
      clamp(
        pos.value.y < 60 ? pos.value.y + size.height.value + 5 : pos.value.y - 42,
        6,
        screen.height.value - 44,
      ) + "px",
  }));
  function save(p: Position) {
    const x = (p.x + size.width.value / 2) / screen.width.value;
    const y = (p.y + size.height.value / 2) / screen.height.value;
    saved.value = { x, y };
  }
  function reset() {
    temporary.value = undefined;
    drag.value = undefined;
    saved.value = null;
  }
  function begin(e: PointerEvent) {
    if (e.button !== 0 || !e.isPrimary || drag.value) return;
    const node = e.currentTarget as HTMLElement;
    node.setPointerCapture(e.pointerId);
    drag.value = { id: e.pointerId, clientX: e.clientX, clientY: e.clientY, start: pos.value };
  }
  function move(e: PointerEvent) {
    const d = drag.value;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.clientX,
      dy = e.clientY - d.clientY;
    if (!temporary.value && Math.hypot(dx, dy) < 3) return;
    temporary.value = limit(d.start.x + dx, d.start.y + dy);
  }
  function end(e: PointerEvent) {
    if (drag.value?.id !== e.pointerId) return;
    if (temporary.value && e.type !== "pointercancel") save(temporary.value);
    drag.value = undefined;
    temporary.value = undefined;
  }
  function key(e: KeyboardEvent) {
    const d = e.shiftKey ? 60 : 12;
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-d, 0],
      ArrowRight: [d, 0],
      ArrowUp: [0, -d],
      ArrowDown: [0, d],
    };
    const delta = steps[e.key];
    if (delta) save(limit(pos.value.x + delta[0], pos.value.y + delta[1]));
    else if (e.key === "Home" || e.key === "Enter" || e.key === " ") reset();
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return { dockStyle, dragging, clipped, restoreStyle, begin, move, end, key, reset };
}
