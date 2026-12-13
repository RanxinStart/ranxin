import { useElementSize, useEventListener } from "@vueuse/core";
import { computed, type Ref, ref, useTemplateRef, watch } from "vue";
import type { Tile } from "@/lib/mapLayout";
import { tileH, tileW } from "@/lib/mapLayout";

export function useMapViewport(
  scene: Ref<{ width: number; height: number; tiles: Tile[] }>,
  selected: Ref<string>,
  key: Ref<string>,
) {
  const surface = useTemplateRef<HTMLElement>("surface");
  const { width, height } = useElementSize(surface);
  const zoom = ref(1);
  const x = ref(0),
    y = ref(0);
  const drag = ref<{ id: number; dx: number; dy: number }>();
  const transform = computed(() => `translate(${x.value}px,${y.value}px) scale(${zoom.value})`);
  function fit() {
    const w = width.value,
      h = height.value;
    if (!w || !h) return;
    zoom.value = Math.max(
      0.26,
      Math.min(1.25, (w - 54) / scene.value.width, (h - 90) / scene.value.height),
    );
    x.value = (w - scene.value.width * zoom.value) / 2;
    y.value = (h - scene.value.height * zoom.value) / 2 - 16;
  }
  function scale(amount: number, u = width.value / 2, v = height.value / 2) {
    const next = Math.min(3, Math.max(0.22, zoom.value * amount));
    x.value = u + ((x.value - u) * next) / zoom.value;
    y.value = v + ((y.value - v) * next) / zoom.value;
    zoom.value = next;
  }
  function center() {
    const t = scene.value.tiles.find((tile) => tile.members.some((n) => n.id === selected.value));
    if (!t) return;
    zoom.value = Math.max(zoom.value, 1);
    x.value = width.value / 2 - (t.x + tileW / 2) * zoom.value;
    y.value = height.value / 2 - (t.y + tileH / 2) * zoom.value;
  }
  function pan(ev: PointerEvent) {
    if (
      ev.button !== 0 ||
      !(ev.target instanceof Element) ||
      ev.target.closest("button,input,a,select")
    )
      return;
    surface.value?.setPointerCapture(ev.pointerId);
    surface.value?.focus({ preventScroll: true });
    drag.value = { id: ev.pointerId, dx: ev.clientX - x.value, dy: ev.clientY - y.value };
  }
  useEventListener(surface, "pointermove", (ev) => {
    if (drag.value?.id !== ev.pointerId) return;
    x.value = ev.clientX - drag.value.dx;
    y.value = ev.clientY - drag.value.dy;
  });
  useEventListener(surface, "lostpointercapture", () => {
    drag.value = undefined;
  });
  useEventListener(
    surface,
    "wheel",
    (ev) => {
      const box = surface.value?.getBoundingClientRect();
      if (!box) return;
      ev.preventDefault();
      scale(Math.exp(-Math.sign(ev.deltaY) * 0.14), ev.clientX - box.left, ev.clientY - box.top);
    },
    { passive: false },
  );
  watch([width, height, key, () => scene.value.width, () => scene.value.height], fit, {
    flush: "post",
  });
  function shortcut(e: KeyboardEvent) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "=" || e.key === "+") scale(1.2);
    else if (e.key === "-") scale(1 / 1.2);
    else if (e.key === "0") fit();
    else if (e.key.toLowerCase() === "f") center();
    else if (e.key === "ArrowLeft") x.value += 60;
    else if (e.key === "ArrowRight") x.value -= 60;
    else if (e.key === "ArrowUp") y.value += 60;
    else if (e.key === "ArrowDown") y.value -= 60;
    else return;
    e.preventDefault();
  }
  return { zoom, drag, transform, fit, scale, center, pan, shortcut };
}
