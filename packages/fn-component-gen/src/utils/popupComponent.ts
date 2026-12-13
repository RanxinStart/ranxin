import type { App, Component, Ref } from "vue";

export const DEFAULT_VIEW_ID = "default";

export type PopupEntry = {
  visible: Ref<boolean>;
  confirm: (res: any) => void;
  close: (rej: any) => void;
  mountComponent: Component | App;
};

type ChangeCb = (map: Map<symbol, PopupEntry>, viewId: string) => void;

const viewPopups = new Map<string, Map<symbol, PopupEntry>>();
const registeredViews = new Set<string>();
const changeCbList = new Set<ChangeCb>();

function isProduction(): boolean {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env;
  return env?.NODE_ENV === "production";
}

function warn(message: string): void {
  if (isProduction()) return;
  console.warn(`[fn-component-gen] ${message}`);
}

function mapOf(viewId: string): Map<symbol, PopupEntry> {
  let map = viewPopups.get(viewId);
  if (!map) {
    map = new Map<symbol, PopupEntry>();
    viewPopups.set(viewId, map);
  }
  return map;
}

export function registerView(viewId: string): boolean {
  if (registeredViews.has(viewId)) {
    warn(`viewId "${viewId}" 已注册，重复宿主将被忽略`);
    return false;
  }
  registeredViews.add(viewId);
  mapOf(viewId);
  notify(viewId);
  return true;
}

export function unregisterView(viewId: string): void {
  registeredViews.delete(viewId);
}

export function isViewRegistered(viewId: string): boolean {
  return registeredViews.has(viewId);
}

export function addPopupComponent(
  viewId: string,
  popupKey: symbol,
  popupComponent: PopupEntry,
): void {
  mapOf(viewId).set(popupKey, popupComponent);
  notify(viewId);
}

export function removePopupComponent(viewId: string, popupKey: symbol): void {
  const map = viewPopups.get(viewId);
  if (!map?.delete(popupKey)) return;
  notify(viewId);
}

export function getPopupMap(viewId: string): Map<symbol, PopupEntry> {
  return mapOf(viewId);
}

export function getPopupComponent(popupKey: symbol): PopupEntry | undefined {
  for (const map of viewPopups.values()) {
    const entry = map.get(popupKey);
    if (entry) return entry;
  }
  return undefined;
}

export function forEachPopup(fn: (entry: PopupEntry) => void): void {
  for (const map of viewPopups.values()) {
    for (const entry of map.values()) fn(entry);
  }
}

/** 宿主卸载时结算其名下所有弹窗，避免调用方 await 永久挂起 */
export function settleViewPopups(viewId: string, reason: string): void {
  const map = viewPopups.get(viewId);
  if (!map) return;
  for (const entry of [...map.values()]) entry.close(reason);
  map.clear();
  notify(viewId);
}

function notify(viewId: string): void {
  const map = viewPopups.get(viewId);
  if (!map) return;
  changeCbList.forEach((cb) => cb(map, viewId));
}

export function onChangePopupComponent(
  cb: ChangeCb,
  viewId?: string,
): () => void {
  if (viewId) {
    const wrapped: ChangeCb = (map, id) => {
      if (id === viewId) cb(map, id);
    };
    changeCbList.add(wrapped);
    return () => changeCbList.delete(wrapped);
  }
  changeCbList.add(cb);
  return () => changeCbList.delete(cb);
}
