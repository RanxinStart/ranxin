import { useElementSize, useEventListener } from "@vueuse/core";
import { computed, type Ref, ref, useTemplateRef, watch } from "vue";

interface ViewportOptions {
  selectedBox: () => { x: number; y: number; w: number; h: number } | undefined;
  minFit?: number;
  preserveOnLayout?: boolean;
  fitWidthOnOpen?: boolean;
}

export function useMapViewport(
  scene: Ref<{ width: number; height: number }>,
  key: Ref<string>,
  options: ViewportOptions,
) {
  const surface = useTemplateRef<HTMLElement>("surface");
  const { width, height } = useElementSize(surface);
  const zoom = ref(1);
  const x = ref(0),
    y = ref(0);
  const drag = ref<{ id: number; dx: number; dy: number }>();
  const transform = computed(() => `translate(${x.value}px,${y.value}px) scale(${zoom.value})`);
  let fitEntireScene = !options.fitWidthOnOpen;
  function placeScene() {
    const w = width.value,
      h = height.value;
    if (!w || !h) return;
    const widthFit = (w - 54) / scene.value.width;
    const heightFit = fitEntireScene ? (h - 90) / scene.value.height : Infinity;
    zoom.value = Math.max(options.minFit ?? 0.26, Math.min(1.25, widthFit, heightFit));
    const offsetX = (w - scene.value.width * zoom.value) / 2;
    const offsetY = (h - scene.value.height * zoom.value) / 2 - 16;
    x.value = options.minFit === undefined ? offsetX : Math.max(8, offsetX);
    y.value = !fitEntireScene ? 12 : options.minFit === undefined ? offsetY : Math.max(8, offsetY);
  }
  function fit() {
    fitEntireScene = true;
    placeScene();
  }
  function scale(amount: number, u = width.value / 2, v = height.value / 2) {
    const next = Math.min(3, Math.max(0.22, zoom.value * amount));
    x.value = u + ((x.value - u) * next) / zoom.value;
    y.value = v + ((y.value - v) * next) / zoom.value;
    zoom.value = next;
  }
  function center() {
    const target = options.selectedBox();
    if (!target) return;
    zoom.value = Math.max(zoom.value, 1);
    x.value = width.value / 2 - (target.x + target.w / 2) * zoom.value;
    y.value = height.value / 2 - (target.y + target.h / 2) * zoom.value;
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
      if (!box || ev.deltaY === 0) return;
      ev.preventDefault();
      scale(Math.exp(-Math.sign(ev.deltaY) * 0.14), ev.clientX - box.left, ev.clientY - box.top);
    },
    { passive: false },
  );
  watch([width, height, key], placeScene, { flush: "post", immediate: true });
  if (!options.preserveOnLayout)
    watch([() => scene.value.width, () => scene.value.height], placeScene, { flush: "post" });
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
