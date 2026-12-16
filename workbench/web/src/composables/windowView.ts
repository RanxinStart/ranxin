import { inject, provide } from "vue";

const key = Symbol("window-view");

/**
 * 每个应用窗口提供一个唯一的 viewId，弹框通过它投递到本窗口的 FunctionGenView 宿主。
 * 不在窗口内时没有 viewId，调用方回退到默认宿主。
 */
export function provideWindowView(id: string): void {
  provide(key, id);
}

export function useWindowView(): string | undefined {
  return inject<string | undefined>(key);
}
