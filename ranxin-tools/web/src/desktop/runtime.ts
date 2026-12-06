import { reactive } from "vue";
import { apps } from "./apps";
import type { AppContext, AppId, AppWindow } from "./types";

type Handler = (payload: unknown) => unknown | Promise<unknown>;
export function createDesktop() {
  const windows = reactive<AppWindow[]>([]);
  const handlers = new Map<string, { owner: string; handler: Handler }>();
  let sequence = 0;
  function focus(id: string) {
    const win = windows.find((item) => item.id === id);
    if (win) {
      const others = windows.filter((item) => item.id !== id).sort((a, b) => a.order - b.order);
      others.forEach((item, index) => {
        item.order = index;
      });
      win.order = others.length;
      win.minimized = false;
    }
  }
  function open(appId: AppId, params?: unknown) {
    if (!apps[appId]) throw new Error(`应用不存在: ${appId}`);
    const existing = windows.find((item) => item.appId === appId);
    if (existing) {
      existing.params = params;
      focus(existing.id);
      return;
    }
    windows.push({
      id: `window-${++sequence}`,
      appId,
      params,
      minimized: false,
      order: windows.length,
    });
  }
  function close(id: string) {
    const index = windows.findIndex((item) => item.id === id);
    if (index < 0) return;
    windows.splice(index, 1);
    for (const [key, value] of handlers) if (value.owner === id) handlers.delete(key);
  }
  function context(win: AppWindow): AppContext {
    return {
      get params() {
        return win.params;
      },
      open,
      close: () => close(win.id),
      provide(name, handler) {
        const key = `${win.appId}:${name}`;
        if (handlers.has(key)) throw new Error(`能力已注册: ${key}`);
        handlers.set(key, { owner: win.id, handler });
        return () => {
          if (handlers.get(key)?.owner === win.id) handlers.delete(key);
        };
      },
      async request(appId, name, payload) {
        const entry = handlers.get(`${appId}:${name}`);
        if (!entry) throw new Error(`应用能力不可用: ${appId}:${name}`);
        return entry.handler(payload);
      },
    };
  }
  return { windows, open, focus, close, context };
}
