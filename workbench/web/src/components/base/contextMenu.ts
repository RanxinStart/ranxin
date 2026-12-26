import type { Component } from "vue";

export interface ContextAction {
  id: string;
  label: string;
  icon?: Component;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
  data?: Readonly<Record<`data-${string}`, string>>;
  select: () => void;
}

export function isContextMenuKey(
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "altKey" | "ctrlKey" | "metaKey" | "isComposing">,
) {
  return (
    !event.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))
  );
}
