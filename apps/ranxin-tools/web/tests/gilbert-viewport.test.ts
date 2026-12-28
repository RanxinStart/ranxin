import { expect, test } from "bun:test";
import { nextTick, ref } from "vue";
import { useImageViewport } from "../src/tools/GilbertObfuscator/composables/useImageViewport";

function setup() {
  const image = ref({ width: 1200, height: 800 });
  const stage = { width: ref(600), height: ref(500) };
  const view = useImageViewport(() => image.value, stage);
  return { image, stage, view };
}

test("适应窗口时两图各自等比居中，跟随预览区而不修改原始尺寸", () => {
  const { image, stage, view } = setup();
  const original = { width: 400, height: 1000 };
  expect(view.canvasStyle(image.value)).toMatchObject({
    width: "600px",
    height: "400px",
    transform: "translate(0px, 50px)",
  });
  expect(view.canvasStyle(original)).toMatchObject({
    width: "200px",
    height: "500px",
    transform: "translate(200px, 0px)",
  });
  stage.width.value = 300;
  expect(view.canvasStyle(image.value).transform).toBe("translate(0px, 150px)");
  expect(view.canvasStyle(original).transform).toBe("translate(50px, 0px)");
  expect(image.value).toEqual({ width: 1200, height: 800 });
  expect(original).toEqual({ width: 400, height: 1000 });
});

test("1:1 平移到边界不露出空白，切换同尺寸预览保留视角，异尺寸恢复适应", async () => {
  const { image, view } = setup();
  view.reset(1);
  view.nudge(-900, 900);
  expect(view.canvasStyle(image.value).transform).toBe("translate(-600px, 0px)");
  image.value = { width: 1200, height: 800 };
  await nextTick();
  expect(view.scale.value).toBe(1);
  expect(view.canvasStyle(image.value).transform).toBe("translate(-600px, 0px)");
  image.value = { width: 300, height: 1000 };
  await nextTick();
  expect(view.manual.value).toBeNull();
  expect(view.canvasStyle(image.value).transform).toBe("translate(225px, 0px)");
});

test("反复缩放有界，拖动忽略其他指针，重置恢复居中", () => {
  const { image, view } = setup();
  for (let i = 0; i < 30; i++) view.zoom(-1);
  expect(view.scale.value).toBe(view.minScale.value);
  for (let i = 0; i < 30; i++) view.zoom(1);
  expect(view.scale.value).toBe(view.maxScale.value);
  view.reset(1);
  const pointer = (pointerId: number, clientX: number) =>
    ({
      currentTarget: { setPointerCapture() {} },
      isPrimary: true,
      button: 0,
      pointerId,
      clientX,
      clientY: 0,
    }) as unknown as PointerEvent;
  view.startPan(pointer(3, 50));
  view.pan(pointer(5, 75));
  expect(view.canvasStyle(image.value).transform).toBe("translate(-300px, -150px)");
  view.pan(pointer(3, 75));
  view.stopPan(pointer(3, 75));
  view.pan(pointer(3, 0));
  expect(view.canvasStyle(image.value).transform).toBe("translate(-275px, -150px)");
  view.reset();
  expect(view.pannable.value).toBe(false);
  expect(view.canvasStyle(image.value).transform).toBe("translate(0px, 50px)");
});
