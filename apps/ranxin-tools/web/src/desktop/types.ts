import type { Component, InjectionKey } from "vue";

export type AppId =
  | "dnf-auction-calculator"
  | "text-draft"
  | "text-transform"
  | "prompt-composer-role"
  | "prompt-composer-scene"
  | "scene-categories"
  | "scene-preview"
  | "scene-manager"
  | "gilbert-obfuscator"
  | "config-hub"
  | "clipboard-tray"
  | "browser"
  | "image-compressor"
  | "memo";
export interface AppDefinition {
  id: AppId;
  name: string;
  /** 图片图标路径（public 目录下），优先使用 */
  iconImage?: string;
  /** 图标库组件（lucide-vue），图片图标缺失时的回退 */
  icon: Component;
  color: string;
  parentId?: AppId;
  windowKind?: "side-panel" | "right-dock";
  component: () => Promise<{ default: Component }>;
}
export type WindowSource = "desktop" | "dock" | "app";
export interface AppWindow {
  id: string;
  appId: AppId;
  params?: unknown;
  parentWindowId?: string;
  minimized: boolean;
  order: number;
  /** 打开来源，决定窗口动画的起点；dock 来源会从底部图标蹦出 */
  source?: WindowSource;
}
export interface AppContext {
  readonly appId: AppId;
  readonly params: unknown;
  open(appId: AppId, params?: unknown, source?: WindowSource): void;
  close(): void;
  provide(name: string, handler: (payload: unknown) => unknown | Promise<unknown>): () => void;
  request(appId: AppId, name: string, payload: unknown): Promise<unknown>;
}
export const appContextKey: InjectionKey<AppContext> = Symbol("app-context");
