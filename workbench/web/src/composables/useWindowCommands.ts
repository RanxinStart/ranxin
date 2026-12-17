import { type InjectionKey, inject, provide } from "vue";
import type { RequestWindow } from "@/lib/windowCommands";

const commandsKey: InjectionKey<RequestWindow> = Symbol("workbenchWindowCommands");

export function provideWindowCommands(requestWindow: RequestWindow) {
  provide(commandsKey, requestWindow);
}

export function useWindowCommands() {
  const requestWindow = inject(commandsKey);
  if (!requestWindow) throw new Error("工作台窗口命令未挂载");
  return requestWindow;
}
