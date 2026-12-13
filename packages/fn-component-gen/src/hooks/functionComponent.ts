import {
  createApp,
  ref,
  type Ref,
  type App,
  h,
  provide,
  defineComponent,
  inject,
} from "vue";
import type { Component, ExtractPropTypes } from "vue";
import { installPlugins } from "../utils/env";
import {
  DEFAULT_VIEW_ID,
  addPopupComponent,
  forEachPopup,
  getPopupComponent,
  isViewRegistered,
  removePopupComponent,
  type PopupEntry,
} from "../utils/popupComponent";

interface IUseFunctionComponentAgr<T extends Component> {
  component: T;
  props?: ExtractPropTypes<T>;
  /** 目标宿主 id；未注册时回退到 body 挂载（开发环境下告警） */
  viewId?: string;
}

function devWarn(message: string): void {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env;
  if (env?.NODE_ENV === "production") return;
  console.warn(`[fn-component-gen] ${message}`);
}

function usePopupEntry(): PopupEntry {
  const key = inject<symbol>("__popupKey");
  if (!key) {
    throw new Error(
      "usePopupApi 需要在使用 useFunctionComponent 的组件中调用",
    );
  }
  const entry = getPopupComponent(key);
  if (!entry) throw new Error("找不到对应的popup实例");
  return entry;
}

/**
 * @name 使用Popup的可见性变量
 * @description 获取当前组件实例的popup可见性
 * @returns Ref<boolean>
 */
export function usePopupVisible(): Ref<boolean> {
  return usePopupEntry().visible;
}

/**
 * @name 使用Popup的确认和关闭方法
 * @description 获取当前组件实例的popup确认和关闭方法
 */
export function usePopupMethods() {
  const entry = usePopupEntry();
  return { confirm: entry.confirm, close: entry.close };
}

/**
 * @name 使用Popup的所有变量和方法
 */
export function usePopupAll() {
  const entry = usePopupEntry();
  return {
    visible: entry.visible,
    confirm: entry.confirm,
    close: entry.close,
  };
}

/**
 * @name useFunctionComponent
 * @description 函数式打开组件；默认投到 'default' 宿主，未注册则回退 body 挂载
 */
export function useFunctionComponent<T extends Component>({
  component,
  props,
  viewId = DEFAULT_VIEW_ID,
}: IUseFunctionComponentAgr<T>) {
  const args = { component, props };
  if (isViewRegistered(viewId)) {
    return templatePattern({ ...args, viewId });
  }
  devWarn(
    `viewId "${viewId}" 尚未注册宿主，已回退到 body 挂载。请确认 <FunctionGenView view-id="${viewId}"> 已渲染。`,
  );
  return createPattern(args);
}

type TPatternArgs<T extends Component> = {
  component: T;
  props?: ExtractPropTypes<T>;
  viewId?: string;
};

/** 只结算一次的控制器，避免 confirm/close 重复调用重复 resolve/reject */
function createSettler<T>(resolve: (value: T) => void, reject: (reason?: unknown) => void) {
  let settled = false;
  return {
    get settled() {
      return settled;
    },
    confirm(value: T) {
      if (settled) return;
      settled = true;
      resolve(value);
    },
    close(reason?: unknown) {
      if (settled) return;
      settled = true;
      reject(reason);
    },
  };
}

function templatePattern<T extends Component>({
  component,
  props,
  viewId = DEFAULT_VIEW_ID,
}: TPatternArgs<T>) {
  return new Promise((resolve, reject) => {
    const visibleRef = ref(false);
    const popupKey = Symbol("popupKey");
    const mountComponent = createMountComponent({ component, props, popupKey });
    const settler = createSettler(resolve, reject);
    let removed = false;

    function remove() {
      visibleRef.value = false;
      if (removed) return;
      removed = true;
      setTimeout(() => removePopupComponent(viewId, popupKey), 300);
    }

    const entry: PopupEntry = {
      visible: visibleRef,
      close: (rej: unknown) => {
        settler.close(rej);
        remove();
      },
      confirm: (res: unknown) => {
        settler.confirm(res);
        remove();
      },
      mountComponent,
    };
    addPopupComponent(viewId, popupKey, entry);

    setTimeout(() => {
      visibleRef.value = true;
    });
  });
}

function createPattern<T extends Component>({
  component,
  props,
}: TPatternArgs<T>) {
  return new Promise((resolve, reject) => {
    const visibleRef = ref(false);
    const popupKey = Symbol("popupKey");
    const mountNode = document.createElement("div");
    const mountComponent = createMountComponent({ component, props, popupKey });
    const app: App = createApp(mountComponent, props);
    const settler = createSettler(resolve, reject);
    const bodyViewId = `__body_${popupKey.toString()}`;
    let removed = false;

    function remove() {
      visibleRef.value = false;
      if (removed) return;
      removed = true;
      setTimeout(() => {
        app.unmount();
        if (mountNode.parentNode) document.body.removeChild(mountNode);
        removePopupComponent(bodyViewId, popupKey);
      }, 300);
    }

    const entry: PopupEntry = {
      visible: visibleRef,
      close: (rej: unknown) => {
        settler.close(rej);
        remove();
      },
      confirm: (res: unknown) => {
        settler.confirm(res);
        remove();
      },
      mountComponent: app,
    };
    addPopupComponent(bodyViewId, popupKey, entry);

    installPlugins(app);
    document.body.appendChild(mountNode);
    app.mount(mountNode);

    setTimeout(() => {
      visibleRef.value = true;
    });
  });
}

type TCreateMountComponent<T extends Component> =
  IUseFunctionComponentAgr<T> & { popupKey: symbol };

function createMountComponent<T extends Component>({
  component,
  props,
  popupKey,
}: TCreateMountComponent<T>) {
  return defineComponent({
    name: component.name,
    setup() {
      provide("__popupKey", popupKey);
      return () => h(component, props);
    },
  });
}

// 路由变化关闭所有弹窗；监听只在首次调用时安装，避免模块导入即访问 window
let popstateInstalled = false;
function ensurePopstate() {
  if (popstateInstalled || typeof window === "undefined") return;
  popstateInstalled = true;
  window.addEventListener("popstate", () => {
    forEachPopup((entry) => entry.close("back"));
  });
}
ensurePopstate();
