import type { RouteLocationRaw } from "vue-router";

export type WindowCommand =
  | { type: "open"; target: RouteLocationRaw }
  | { type: "switchApp" | "pressDock" | "activate" | "minimize" | "close"; id: string }
  | { type: "toggleDesktop" | "tile" };
export type RequestWindow = (command: WindowCommand) => void;

type WindowState = { active: boolean; minimized: boolean };

export function dockPrimaryAction(target: WindowState | undefined) {
  if (!target) return;
  return target.active && !target.minimized ? "minimize" : "activate";
}
type WindowController = {
  state: (id: string) => WindowState | undefined;
  open: (target: RouteLocationRaw) => void;
  link: (path: string) => RouteLocationRaw;
  activate: (id: string) => void;
  minimize: (id: string) => void;
  close: (id: string) => void;
  toggleDesktop: () => void;
  tile: () => void;
};

// 入口描述操作意图，不处理路由、动画、DOM 或原生窗口。
export function createWindowDispatcher(controller: WindowController): RequestWindow {
  return (command) => {
    switch (command.type) {
      case "open":
        return controller.open(command.target);
      case "switchApp":
        return controller.state(command.id)
          ? controller.activate(command.id)
          : controller.open(controller.link(command.id));
      case "pressDock": {
        const action = dockPrimaryAction(controller.state(command.id));
        if (action) controller[action](command.id);
        return;
      }
      case "activate":
      case "minimize":
      case "close":
        return controller[command.type](command.id);
      case "toggleDesktop":
      case "tile":
        return controller[command.type]();
    }
  };
}
