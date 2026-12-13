import { expect, test, describe, beforeEach } from "bun:test";
import "./setup-dom";
import { createApp, defineComponent, h, nextTick } from "vue";
import { FunctionGenView, useFunctionComponent, usePopupMethods } from "../dist/index.js";

const Popup = defineComponent({
  name: "TestPopup",
  setup() {
    const { confirm, close } = usePopupMethods();
    return () =>
      h("div", { class: "test-popup" }, [
        h("button", { class: "ok", onClick: () => confirm("YES") }),
        h("button", { class: "no", onClick: () => close("cancel") }),
      ]);
  },
});

async function mountView(id: string) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const app = createApp({
    setup: () => () => h(FunctionGenView, { viewId: id }),
  });
  app.mount(host);
  await nextTick();
  return { app, host };
}

function click(viewId: string, cls: string, index = 0) {
  const view = document.querySelector(`section[data-fn-view-id="${viewId}"]`)!;
  view.querySelectorAll<HTMLButtonElement>(`.${cls}`)[index]!.click();
}

function clickBody(cls: string, index = 0) {
  document.querySelectorAll<HTMLButtonElement>(`.${cls}`)[index]!.click();
}

describe("function component integration (built dist)", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  test("注册宿主后弹窗渲染到指定容器，confirm 兑现 Promise", async () => {
    const { app, host } = await mountView("win-a");
    const promise = useFunctionComponent({ component: Popup, viewId: "win-a" });
    await nextTick();
    await new Promise((r) => setTimeout(r, 20));

    const view = host.querySelector('section[data-fn-view-id="win-a"]');
    expect(view).toBeTruthy();
    expect(view!.querySelector(".test-popup")).toBeTruthy();

    click("win-a", "ok");
    expect(await promise).toBe("YES");
    app.unmount();
  });

  test("close 拒绝 Promise，重复 confirm 不二次结算", async () => {
    const { app } = await mountView("win-b");
    const promise = useFunctionComponent({ component: Popup, viewId: "win-b" });
    await nextTick();
    click("win-b", "no");
    click("win-b", "ok");
    await expect(promise).rejects.toBe("cancel");
    app.unmount();
  });

  test("未注册 viewId 回退 createPattern，挂载到 body 且能结算", async () => {
    const origWarn = console.warn;
    let warned = false;
    console.warn = () => { warned = true; };
    const promise = useFunctionComponent({ component: Popup, viewId: "not-registered" });
    await nextTick();
    expect(document.body.querySelector(".test-popup")).toBeTruthy();
    expect(warned).toBe(true);

    clickBody("ok");
    expect(await promise).toBe("YES");
    console.warn = origWarn;
  });

  test("宿主卸载结算名下弹窗，调用方收到 view-unmounted", async () => {
    const { app } = await mountView("win-c");
    const promise = useFunctionComponent({ component: Popup, viewId: "win-c" });
    await nextTick();
    app.unmount();
    await expect(promise).rejects.toBe("view-unmounted");
  });

  test("默认 viewId 兼容老代码，无参调用走 default 宿主", async () => {
    const { app, host } = await mountView("default");
    const promise = useFunctionComponent({ component: Popup });
    await nextTick();
    expect(host.querySelector('section[data-fn-view-id="default"]')).toBeTruthy();
    click("default", "ok");
    expect(await promise).toBe("YES");
    app.unmount();
  });

  test("多容器并行：两个弹窗分别渲染到各自窗口，互不串台", async () => {
    const a = await mountView("win-x");
    const b = await mountView("win-y");
    const pA = useFunctionComponent({ component: Popup, viewId: "win-x" });
    const pB = useFunctionComponent({ component: Popup, viewId: "win-y" });
    await nextTick();
    expect(a.host.querySelectorAll(".test-popup").length).toBe(1);
    expect(b.host.querySelectorAll(".test-popup").length).toBe(1);

    click("win-x", "ok");
    click("win-y", "ok");
    expect(await pA).toBe("YES");
    expect(await pB).toBe("YES");
    a.app.unmount();
    b.app.unmount();
  });

  test("重复 viewId 的第二个宿主被忽略，弹窗只渲染一份", async () => {
    const origWarn = console.warn;
    let warned = false;
    console.warn = () => { warned = true; };
    const first = await mountView("dup");
    const second = await mountView("dup");
    const promise = useFunctionComponent({ component: Popup, viewId: "dup" });
    await nextTick();
    expect(warned).toBe(true);
    expect(first.host.querySelectorAll(".test-popup").length).toBe(1);
    expect(second.host.querySelectorAll(".test-popup").length).toBe(0);
    click("dup", "ok");
    expect(await promise).toBe("YES");
    first.app.unmount();
    second.app.unmount();
    console.warn = origWarn;
  });

  test("同一宿主多个弹窗，各自 Promise 独立结算", async () => {
    const MultiPopup = defineComponent({
      name: "MultiPopup",
      setup() {
        const label = String(Math.random());
        const { confirm } = usePopupMethods();
        return () =>
          h("div", { class: "multi-popup", "data-label": label }, [
            h("button", { class: "ok", onClick: () => confirm(label) }),
          ]);
      },
    });
    const { app } = await mountView("win-m");
    const p1 = useFunctionComponent({ component: MultiPopup, viewId: "win-m" });
    const p2 = useFunctionComponent({ component: MultiPopup, viewId: "win-m" });
    await nextTick();
    const labels = [...document.querySelectorAll('section[data-fn-view-id="win-m"] .multi-popup')]
      .map((el) => el.getAttribute("data-label")!);
    expect(labels.length).toBe(2);

    click("win-m", "ok", 1);
    expect(await p2).toBe(labels[1]);
    click("win-m", "ok", 0);
    expect(await p1).toBe(labels[0]);
    app.unmount();
  });
});
