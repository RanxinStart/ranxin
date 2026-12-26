import { usePreferredReducedMotion, useTimeoutFn } from "@vueuse/core";
import { nextTick, ref, watch } from "vue";
import { useRouter } from "vue-router";

export function useAppFolderMotion(
  dismiss: () => void,
  isEntry: (path: string) => boolean,
  explicitTrigger: () => HTMLElement | undefined,
) {
  const router = useRouter();
  const folderPath = router.currentRoute.value.path;
  const heading = ref<HTMLElement>();
  const trigger = document.activeElement;
  const reduced = usePreferredReducedMotion();
  const closing = ref(false);
  let action: (() => void) | undefined;
  let dismissed = false;
  const { start, stop } = useTimeoutFn(finishClose, 195, { immediate: false });

  function finishClose() {
    const callback = action;
    action = undefined;
    stop();
    callback?.();
  }
  function fold(callback: () => void) {
    if (closing.value) return;
    closing.value = true;
    if (reduced.value === "reduce") callback();
    else {
      action = callback;
      start();
    }
  }
  function onOpenChange(open: boolean) {
    if (open || closing.value) return;
    dismissed = true;
    fold(dismiss);
  }
  function onAnimationEnd(event: AnimationEvent) {
    if (closing.value && event.animationName.startsWith("fold-app-folder")) finishClose();
  }
  function launchEntry(event: MouseEvent) {
    if (closing.value) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const link =
      event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a[href]");
    if (
      !link ||
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      link.target ||
      link.origin !== location.origin ||
      !isEntry(link.pathname)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    fold(() => {
      void router.push(`${link.pathname}${link.search}${link.hash}`).finally(() => {
        if (router.currentRoute.value.path === folderPath) closing.value = false;
      });
    });
  }
  watch(reduced, (value) => {
    if (value === "reduce" && closing.value) finishClose();
  });
  async function restoreFocus() {
    await nextTick();
    const opener = explicitTrigger();
    if (opener) {
      // 启动 App 时由目标窗口接管焦点；仅手动收起时回到启动图标。
      if (dismissed && opener.isConnected && !opener.closest("[inert]"))
        opener.focus({ preventScroll: true });
      return;
    }
    const destination = router.currentRoute.value;
    if (destination.path === folderPath) return;
    if (isEntry(destination.path)) {
      const target = document.querySelector<HTMLElement>(
        `[data-window="${CSS.escape(destination.path)}"][data-active="true"]:not([inert])`,
      );
      if (target && !target.contains(document.activeElement)) target.focus({ preventScroll: true });
      return;
    }
    const active = document.querySelector<HTMLElement>('[data-window][data-active="true"]');
    const launcher = document
      .querySelector(`[data-desktop-app="${CSS.escape(folderPath)}"]`)
      ?.closest("button");
    if (
      dismissed &&
      trigger instanceof HTMLElement &&
      trigger.isConnected &&
      trigger !== document.body &&
      !trigger.closest("[inert]")
    ) {
      trigger.focus({ preventScroll: true });
    } else {
      (active ?? launcher ?? document.querySelector<HTMLElement>("[data-more-apps]"))?.focus({
        preventScroll: true,
      });
    }
  }
  return { heading, closing, fold, onOpenChange, onAnimationEnd, launchEntry, restoreFocus };
}
