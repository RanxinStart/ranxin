import type { Component, InjectionKey } from "vue";

export type AppId = "dnf-auction-calculator" | "text-draft" | "text-transform";
export interface AppDefinition {
  id: AppId;
  name: string;
  icon: string;
  color: string;
  component: () => Promise<{ default: Component }>;
}
export interface AppWindow {
  id: string;
  appId: AppId;
  params?: unknown;
  minimized: boolean;
  order: number;
}
export interface AppContext {
  readonly params: unknown;
  open(appId: AppId, params?: unknown): void;
  close(): void;
  provide(name: string, handler: (payload: unknown) => unknown | Promise<unknown>): () => void;
  request(appId: AppId, name: string, payload: unknown): Promise<unknown>;
}
export const appContextKey: InjectionKey<AppContext> = Symbol("app-context");
