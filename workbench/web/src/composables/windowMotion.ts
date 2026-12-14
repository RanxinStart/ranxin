import { useEventListener, usePreferredReducedMotion } from "@vueuse/core";
import { onBeforeUnmount, watch } from "vue";

type Anchor = { x: number; y: number; size: number };
const clicks = new Map<string, { point: Anchor; time: number }>();
function measure(el: Element | null) {
  if (!el) return;
  const box = el.getBoundingClientRect();
  if (
    !box.width ||
    !box.height ||
    box.right <= 0 ||
    box.bottom <= 0 ||
    box.left >= innerWidth ||
    box.top >= innerHeight
  )
    return;
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    size: Math.min(box.width, box.height),
  };
}
// The launcher's popover may disappear before the router has loaded the new application.
export function trackLaunchers() {
  useEventListener(
    document,
    "click",
    (e) => {
      if (!(e.target instanceof Element)) return;
      const icon = e.target.closest<HTMLElement>("[data-desktop-app],[data-dock-app]");
      const id = icon?.dataset.desktopApp ?? icon?.dataset.dockApp;
      const point = measure(icon ?? null);
      if (id && point) clicks.set(id, { point, time: performance.now() });
    },
    { capture: true },
  );
}
function anchor(id: string, enter: boolean, restore: boolean) {
  const click = clicks.get(id);
  clicks.delete(id);
  if (enter && click && performance.now() - click.time < 1500) return click.point;
  const dock = () => measure(document.querySelector('[data-dock-app="' + CSS.escape(id) + '"]'));
  if (!enter || restore) return dock();
  return measure(document.querySelector('[data-desktop-app="' + CSS.escape(id) + '"]')) ?? dock();
}
export function useWindowMotion(id: string) {
  const preference = usePreferredReducedMotion();
  let running: Animation | undefined;
  function cancel() {
    running?.cancel();
    running = undefined;
  }
  watch(preference, cancel);
  onBeforeUnmount(cancel);
  function play(
    node: HTMLElement,
    frames: Keyframe[],
    duration: number,
    easing: string,
    done?: () => void,
  ) {
    cancel();
    if (preference.value === "reduce" || !node.animate) {
      done?.();
      return;
    }
    const animation = node.animate(frames, { duration, easing });
    running = animation;
    const finish = () => {
      if (running === animation) running = undefined;
      done?.();
    };
    animation.onfinish = finish;
    animation.oncancel = finish;
  }
  function fly(el: Element, enter: boolean, restore: boolean, mobile: boolean, done: () => void) {
    if (!(el instanceof HTMLElement)) {
      done();
      return;
    }
    cancel();
    const target = anchor(id, enter, restore);
    const rect = el.getBoundingClientRect();
    const dx = target ? target.x - rect.left - rect.width / 2 : 0;
    const dy = target ? target.y - rect.top - rect.height / 2 : 80;
    const scale = target
      ? Math.max(0.12, Math.min(0.35, target.size / Math.max(1, rect.width)))
      : 0.35;
    const icon = {
      transform: mobile
        ? "translateY(14px) scale(.985)"
        : "translate(" + dx + "px," + dy + "px) scale(" + scale + ")",
      opacity: 0,
      borderRadius: "28px",
    };
    const windowFrame = {
      transform: "translate(0,0) scale(1)",
      opacity: 1,
      borderRadius: getComputedStyle(el).borderRadius,
    };
    play(
      el,
      enter ? [icon, windowFrame] : [windowFrame, icon],
      mobile ? 150 : enter ? 420 : 260,
      enter ? "cubic-bezier(0.16,1,0.3,1.06)" : "cubic-bezier(0.4,0,1,1)",
      done,
    );
  }
  function reposition(el: HTMLElement, from: DOMRect) {
    cancel();
    const to = el.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) return;
    const x = from.left - to.left + (from.width - to.width) / 2;
    const y = from.top - to.top + (from.height - to.height) / 2;
    play(
      el,
      [
        {
          transform:
            "translate(" +
            x +
            "px," +
            y +
            "px) scale(" +
            from.width / to.width +
            "," +
            from.height / to.height +
            ")",
        },
        { transform: "none" },
      ],
      300,
      "cubic-bezier(.2,.84,.25,1)",
    );
  }
  return { cancel, fly, reposition };
}
