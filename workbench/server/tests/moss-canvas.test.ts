import { expect, test } from "bun:test";
import {
  defaultMossCanvas,
  type MossCanvasSize,
  mossRatios,
  mossResolutions,
  resolveMossCanvas,
} from "../../shared/mossCanvas.ts";
import { startModelServer } from "../src/modules/local-models/serve.ts";

test("每档都确实增加原生像素，七种长宽比精确成立，最多一兆像素", () => {
  for (const ratio of mossRatios) {
    const [rw, rh] = ratio.split(":").map(Number);
    if (!rw || !rh) throw Error("比例无效");
    let last = 0;
    for (const { id } of mossResolutions) {
      const { width, height } = resolveMossCanvas({ ratio, resolution: id });
      expect((width % 16) + (height % 16)).toBe(0);
      expect(width * rh).toBe(height * rw);
      expect(width * height).toBeGreaterThan(last);
      expect(width * height).toBeLessThanOrEqual(1024 ** 2);
      last = width * height;
    }
  }
  expect(resolveMossCanvas(defaultMossCanvas)).toEqual({ width: 1024, height: 576 });
});

test("画布节点及参数由运行中的 MOSS 服务发布：默认、纵向以及拒绝越界", async () => {
  const received: (MossCanvasSize | undefined)[] = [];
  const server = startModelServer(
    "moss-image-sft",
    0,
    async (_bytes, _type, canvas) => {
      received.push(canvas);
      return canvas;
    },
    ["text/plain"],
    "cuda",
  );
  try {
    const definition = await (await fetch(new URL("/workflow", server.url))).json();
    expect(definition.canvasProtocol).toBe("moss-canvas-v1");
    expect(definition.stages.map((step: { id: string }) => step.id)).toEqual([
      "file",
      "canvas",
      "model",
      "output",
    ]);
    const post = (params: string) =>
      fetch(new URL("/workflow/jobs" + params, server.url), {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "山间日出",
      });
    for (const suffix of [
      "?ratio=16:0",
      "?resolution=4k",
      "?ratio=3:4&ratio=1:1",
      "?resolution=",
      "?ratio=",
    ])
      expect((await post(suffix)).status).toBe(400);
    for (const query of ["", "?ratio=9:16&resolution=detail"]) {
      const response = await post(query);
      expect(response.status).toBe(202);
      const { id } = await response.json();
      let done = false;
      for (let i = 0; i < 30; i++) {
        const job = await (await fetch(new URL("/jobs/" + id, server.url))).json();
        if (job.status === "completed") {
          done = true;
          break;
        }
        await Bun.sleep(10);
      }
      expect(done).toBe(true);
    }
    expect(received).toEqual([
      { width: 1024, height: 576 },
      { width: 720, height: 1280 },
    ]);
  } finally {
    await server.stop(true);
  }
});

test.each([
  ["moss-image-sft", "external"],
  ["galtransl-v4", "cpu"],
])("非原生服务不声明也不接受画布参数：%s/%s", async (id, provider) => {
  if (!id) throw Error("缺少模型 ID");
  const server = startModelServer(id, 0, async () => null, ["text/plain"], provider);
  try {
    const definition = await (await fetch(new URL("/workflow", server.url))).json();
    expect(definition.canvasProtocol).toBeUndefined();
    expect(definition.stages.some((s: { id: string }) => s.id === "canvas")).toBe(false);
    expect(
      (
        await fetch(new URL("/jobs?ratio=1:1", server.url), {
          method: "POST",
          headers: { "Content-Type": "text/plain" },
          body: "测试",
        })
      ).status,
    ).toBe(400);
  } finally {
    await server.stop(true);
  }
});
