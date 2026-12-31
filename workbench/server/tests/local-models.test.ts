import { expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { LOCAL_MODELS, type ModelDownload } from "../../shared/local-models.ts";
import { isPreferenceValue, modelModeKey } from "../../shared/preferences.ts";
import dictionary from "../src/modules/local-models/data/wd-tags-zh.json";
import { downloadModel } from "../src/modules/local-models/download.ts";
import { translationPrefix } from "../src/modules/local-models/galtransl.ts";
import { createModelLifecycle } from "../src/modules/local-models/lifecycle.ts";
import { inspectModel, localModelRoutes } from "../src/modules/local-models/mod.ts";
import {
  blocked,
  createScheduler,
  parseGpu,
  parseGpus,
} from "../src/modules/local-models/resources.ts";
import { startModelServer } from "../src/modules/local-models/serve.ts";

test("retains multiple GPU readings and tolerates unsupported vendor counters", () => {
  const devices = parseGpus(
    [
      "0, RTX 3080, 15, 12288, 6500, 110.2, 54, 38, 1755, 3",
      "1, RTX A2000, 0, 6144, 6000, [N/A], 40, [N/A], 200, 0",
      "2, GPU unavailable",
    ].join("\r\n"),
  );
  expect(
    devices.map(({ index, fan, clock, memoryActivity }) => [index, fan, clock, memoryActivity]),
  ).toEqual([
    [0, 38, 1755, 3],
    [1, null, 200, 0],
  ]);
});

test("performance profiles validate preferences and separate GPU and RAM pressure", () => {
  const gpu = parseGpu("RTX 3080, 15, 12288, 6500, 110.2, 54");
  expect(gpu?.temperature).toBe(54);
  expect(parseGpu("unavailable")).toBeNull();
  expect(parseGpu("GPU, 10, 9000, 123, [N/A], [N/A]")?.power).toBeNull();
  const model = LOCAL_MODELS.find((m) => m.runtime === "moss");
  if (!model) throw Error("missing MOSS");
  const sample = { gpu, at: 1, ram: 65000, free: 18000, cpu: 11, cores: 20 };
  const request = {
    model,
    gpu: true,
    task: { model: model.name, phase: "infer" as const, mode: "balanced" as const, since: 1 },
  };
  expect(blocked(request, sample)).toBeUndefined();
  expect(blocked({ ...request, task: { ...request.task, mode: "background" } }, sample)).toContain(
    "显存",
  );
  expect(blocked(request, { ...sample, free: 8000 })).toContain("内存");
  expect(blocked(request, { ...sample, cpu: 99 })).toContain("负载");
  expect(
    blocked({ ...request, task: { ...request.task, mode: "full" } }, { ...sample, cpu: 99 }),
  ).toBeUndefined();
  for (const mode of ["background", "balanced", "full"])
    expect(isPreferenceValue(modelModeKey, mode)).toBe(true);
  expect(isPreferenceValue(modelModeKey, "other")).toBe(false);
});
test("managed jobs share a permit, report progress and release on stop", async () => {
  const scheduler = createScheduler(async () => ({
    at: Date.now(),
    cpu: 1,
    cores: 20,
    free: 20000,
    ram: 64000,
    gpu: null,
  }));
  const granted: string[] = [];
  const model = LOCAL_MODELS[0];
  if (!model) throw Error("missing model");
  for (const id of ["one", "two", "three"])
    scheduler.enqueue({
      id,
      model,
      gpu: false,
      task: { model: id, mode: "balanced", phase: "infer", since: Date.now() },
      reply: (ok) => {
        if (ok) granted.push(id);
      },
    });
  await Bun.sleep(5);
  expect(granted).toEqual(["one"]);
  scheduler.step("one", 12, 50);
  expect(scheduler.snapshot().active?.step).toBe(12);
  scheduler.release("two");
  scheduler.release("one");
  await Bun.sleep(5);
  expect(granted).toEqual(["one", "three"]);
  scheduler.release("three");
  expect(scheduler.snapshot().active).toBeUndefined();
});
test("resource gate denies a timed out request and lets a runnable job through", async () => {
  const model = LOCAL_MODELS[0];
  if (!model) throw Error("missing model");
  const scheduler = createScheduler(
    async () => ({
      at: Date.now(),
      cpu: 98,
      cores: 20,
      free: 20000,
      ram: 64000,
      gpu: null,
    }),
    0,
  );
  const results: boolean[] = [];
  for (const mode of ["background", "full"] as const)
    scheduler.enqueue({
      id: mode,
      model,
      gpu: false,
      task: { model: mode, mode, phase: "load", since: 0 },
      reply: (ok) => results.push(ok),
    });
  await Bun.sleep(5);
  expect(results).toEqual([false, true]);
  scheduler.release("full");
});

test("MOSS accepts bounded prompts and serves a single PNG result", async () => {
  const model = LOCAL_MODELS.find((m) => m.runtime === "moss");
  if (!model) throw new Error("Missing MOSS");
  expect(model.files.reduce((n, f) => n + f.bytes, 0)).toBe(10972818224);
  expect(model.files.every((f) => /^[0-9a-f]{64}$/.test(f.sha256))).toBe(true);
  let unlock!: () => void;
  const gate = new Promise<void>((resolve) => {
    unlock = resolve;
  });
  const server = startModelServer(
    model.id,
    0,
    async (input) => {
      await gate;
      return { png: "iVBOR", prompt: new TextDecoder().decode(input) };
    },
    model.inputTypes,
    "cuda",
    false,
  );
  const post = (body: string) =>
    fetch(new URL("/workflow/jobs", server.url), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body,
    });
  try {
    expect((await post(" ")).status).toBe(400);
    expect((await post("字".repeat(1400))).status).toBe(413);
    const first = await post("雪山");
    expect(first.status).toBe(202);
    expect((await post("蓝天")).status).toBe(429);
    unlock();
    const { id } = await first.json();
    const read = async () => (await fetch(new URL(`/workflow/jobs/${id}`, server.url))).json();
    for (let i = 0; i < 30 && (await read()).status !== "completed"; i++) await Bun.sleep(5);
    expect((await read()).result).toEqual({ png: "iVBOR", prompt: "雪山" });
  } finally {
    unlock();
    await server.stop(true);
  }
});

test("MOSS rejects a range server that ignores the offset before writing weights", async () => {
  const root = await mkdtemp(join(tmpdir(), "ranxin-moss-range-"));
  try {
    const model = LOCAL_MODELS.find((m) => m.runtime === "moss");
    if (!model) throw new Error("Missing MOSS");
    const first = model.files[0];
    let seen = false;
    await expect(
      downloadModel(
        root,
        model,
        { state: "downloading", bytes: 0, totalBytes: first.bytes },
        new AbortController().signal,
        async (url, init) => {
          expect(String(url)).toBe(first.url);
          if (new Headers(init?.headers).get("Range") === "bytes=0-33554431") seen = true;
          return new Response("unexpected full file");
        },
      ),
    ).rejects.toThrow("分段响应异常");
    expect(seen).toBe(true);
    expect(await readdir(root)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("MOSS nested downloads verify content and keep revision paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "ranxin-moss-test-"));
  try {
    const bytes = Buffer.from("weights");
    const name = "vae/config.json";
    const model = {
      source: "https://example.test",
      revision: "rev",
      files: [
        { name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") },
      ],
    };
    await downloadModel(
      root,
      model,
      { state: "downloading", bytes: 0, totalBytes: bytes.length },
      new AbortController().signal,
      async (url) => {
        expect(String(url)).toBe("https://example.test/resolve/rev/vae/config.json");
        return new Response(bytes);
      },
    );
    expect(await readFile(join(root, name))).toEqual(bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the fixed workflow localizes the result once and serves JSON, text and CSV from the same job", async () => {
  expect(Object.keys(dictionary)).toHaveLength(10861);
  expect(Object.values(dictionary).every((label) => /\p{Script=Han}/u.test(label))).toBe(true);
  let calls = 0;
  const server = startModelServer(
    "wd-swinv2-tagger-v3",
    0,
    async () => {
      calls++;
      return {
        rating: [{ tag: "general", score: 0.99 }],
        general: [{ tag: "blue_eyes", score: 0.98 }],
        characters: [{ tag: "hoshino_ai_(oshi_no_ko)", score: 0.91 }],
      };
    },
    ["image/png"],
    "cpu",
    true,
  );
  const read = (path: string, init?: RequestInit) => fetch(new URL(path, server.url), init);
  try {
    const contract = await (await read("/workflow")).json();
    expect(contract.stages.map((step: { id: string }) => step.id)).toEqual([
      "file",
      "model",
      "output",
    ]);
    const response = await read(contract.paths.submit, {
      method: "POST",
      headers: { "Content-Type": "image/png" },
      body: new Uint8Array([1]),
    });
    expect(response.status).toBe(202);
    const { id } = await response.json();
    const path = `/workflow/jobs/${id}`;
    for (let i = 0; i < 20 && (await (await read(path)).json()).status !== "completed"; i++)
      await Bun.sleep(5);
    const json = await (await read(path)).json();
    expect(json.result.rating[0]).toEqual({ tag: "general", label: "全年龄", score: 0.99 });
    expect(JSON.parse(json.output.text)).toEqual(json.result);
    const plain = await (await read(`${path}?format=tags`)).json();
    expect(plain.output.text).toContain("星野爱");
    expect(plain.output.text).not.toContain("blue_eyes");
    const csv = await (await read(`${path}?format=csv`)).json();
    expect(csv.output.text).toContain("中文标签,原始标签,置信度,分类");
    expect(csv.output.text).toContain("内容分级");
    expect((await read(`${path}?format=pdf`)).status).toBe(400);
    expect((await (await read(`/jobs/${id}`)).json()).result).toEqual(json.result);
    expect(calls).toBe(1);
  } finally {
    await server.stop(true);
  }
});

test("directory settings return the repository default and browse only subdirectories", async () => {
  const repository = await mkdtemp(join(tmpdir(), "ranxin-model-root-"));
  const defaultRoot = join(repository, ".local", "local-models");
  const otherRoot = join(repository, "weights");
  const routes = localModelRoutes(repository);
  async function request(method: string, root?: string, initial = false) {
    const route = routes.find(
      (entry) => entry.method === method && entry.segments.at(-1) === "folder",
    );
    if (!route) throw new Error("directory settings route missing");
    const req = Object.assign(Readable.from([JSON.stringify({ root, initial })]), {
      headers: {
        "x-ranxin-action": "browse-local-model-folders",
        "content-type": "application/json",
      },
    }) as unknown as IncomingMessage;
    const result = await route.handler({
      req,
      method,
      params: {},
      head: false,
      url: new URL("http://127.0.0.1/api/local-models/folder"),
    });
    return JSON.parse(String(result.body));
  }
  try {
    await mkdir(otherRoot);
    await writeFile(join(repository, "plain.txt"), "not a directory");
    expect(await request("GET")).toEqual({ defaultRoot });
    expect(await request("POST", defaultRoot, true)).toMatchObject({
      root: repository,
      folders: [{ name: "weights", path: otherRoot }],
    });
    expect(await request("POST", otherRoot)).toEqual({
      root: otherRoot,
      parent: repository,
      folders: [],
    });
    await expect(request("POST", defaultRoot)).rejects.toThrow();
  } finally {
    await rm(repository, { recursive: true, force: true });
  }
});

test("detects model folders without a marker and rejects incomplete files", async () => {
  const root = await mkdtemp(join(tmpdir(), "ranxin-models-"));
  const model = LOCAL_MODELS[0];
  const directory = join(root, model.id);
  try {
    expect((await inspectModel(root, model)).files.every((file) => !file.present)).toBe(true);
    await mkdir(directory);
    await writeFile(join(directory, "model.onnx"), "truncated");
    await writeFile(join(directory, "selected_tags.csv"), Buffer.alloc(308_468));
    const status = await inspectModel(root, model);
    expect(status.files.map(({ present }) => present)).toEqual([false, true]);
    expect(await inspectModel(directory, model)).toEqual(status);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("streams pinned downloads with byte accounting, preserves valid files and cleans up failures", async () => {
  const root = await mkdtemp(join(tmpdir(), "ranxin-model-download-"));
  const payload = Buffer.from("verified test bytes");
  const hash = createHash("sha256").update(payload).digest("hex");
  const model = {
    source: "https://example.test/model",
    revision: "verified-revision",
    files: [{ name: "weights.bin", bytes: payload.length, sha256: hash }],
  };
  const progress: ModelDownload = { state: "downloading", bytes: 0, totalBytes: payload.length };
  const abort = new AbortController();
  const validFetch = async (url: Parameters<typeof fetch>[0]) => {
    expect(String(url)).toBe("https://example.test/model/resolve/verified-revision/weights.bin");
    return new Response(payload);
  };
  try {
    await expect(
      downloadModel(
        root,
        model,
        progress,
        abort.signal,
        async () => new Response(Buffer.alloc(payload.length)),
      ),
    ).rejects.toThrow("SHA-256");
    expect(await readdir(root)).toEqual([]);
    await downloadModel(root, model, progress, abort.signal, validFetch);
    expect(progress.bytes).toBe(payload.length);
    expect(await readFile(join(root, "weights.bin"))).toEqual(payload);
    await downloadModel(root, model, progress, abort.signal, async () => {
      throw new Error("verified file was downloaded again");
    });
    const cancelled = new AbortController();
    const cancelledRoot = join(root, "cancel");
    await expect(
      downloadModel(cancelledRoot, model, progress, cancelled.signal, async () => {
        cancelled.abort();
        return new Response(payload);
      }),
    ).rejects.toThrow();
    expect(await readdir(cancelledRoot)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("keeps model jobs in order, reports results and rejects unsupported requests", async () => {
  let release!: () => void;
  const firstJob = new Promise<void>((resolve) => {
    release = resolve;
  });
  const started: number[] = [];
  const server = startModelServer("test", 0, async (image) => {
    const marker = image[0] ?? 0;
    started.push(marker);
    if (marker === 1) await firstJob;
    if (marker === 3) throw new Error("example failure");
    return { tag: marker };
  });
  const request = (path: string, init?: RequestInit) => fetch(new URL(path, server.url), init);
  async function submit(value: number) {
    const response = await request("/jobs", {
      method: "POST",
      headers: { "Content-Type": "image/png" },
      body: new Uint8Array([value]),
    });
    expect(response.status).toBe(202);
    return (await response.json()).id as string;
  }
  async function job(id: string) {
    return (await request(`/jobs/${id}`)).json();
  }
  try {
    expect((await (await request("/health")).json()).id).toBe("test");
    expect((await request("/jobs", { method: "POST", body: "text" })).status).toBe(415);
    expect((await request("/health", { headers: { Origin: "https://example.org" } })).status).toBe(
      403,
    );
    const first = await submit(1);
    const second = await submit(2);
    const third = await submit(3);
    expect((await job(first)).status).toBe("running");
    expect((await job(second)).status).toBe("queued");
    release();
    for (let i = 0; i < 20 && (await job(third)).status !== "failed"; i++) await Bun.sleep(5);
    expect((await job(second)).result).toEqual({ tag: 2 });
    expect((await job(third)).status).toBe("failed");
    expect(started).toEqual([1, 2, 3]);
  } finally {
    release();
    await server.stop(true);
  }
});

test.each(["qwen3-1-7b-q4-k-m", "lfm3-1-7b-q4-k-m"])(
  "%s 工作流实时推送文本并在完成后关闭流",
  async (modelId) => {
    let emit!: (chunk: string) => void;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const server = startModelServer(
      modelId,
      0,
      async (_body, _type, _canvas, onChunk) => {
        emit = onChunk!;
        await pending;
        return { response: "你好" };
      },
      ["text/plain"],
    );
    try {
      const submitted = await fetch(new URL("/workflow/jobs", server.url), {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: "问好",
      });
      const { id } = await submitted.json();
      const eventResponse = await fetch(new URL(`/workflow/jobs/${id}/events`, server.url));
      expect(eventResponse.headers.get("content-type")).toContain("text/event-stream");
      const reader = eventResponse.body!.getReader();
      await reader.read();
      for (let i = 0; !emit && i < 100; i++) await Bun.sleep(5);
      emit("你");
      const first = new TextDecoder().decode((await reader.read()).value);
      expect(first).toContain('"partial":"你"');
      emit("好");
      const second = new TextDecoder().decode((await reader.read()).value);
      expect(second).toContain('"partial":"你好"');
      finish();
      const final = new TextDecoder().decode((await reader.read()).value);
      expect(final).toContain('"status":"completed"');
      expect((await reader.read()).done).toBe(true);
      const replay = await fetch(new URL(`/workflow/jobs/${id}/events`, server.url));
      expect(await replay.text()).toContain('"status":"completed"');
    } finally {
      finish();
      await server.stop(true);
    }
  },
);

test("调研模型没有适配器时不能启动", () => {
  const model = { ...LOCAL_MODELS[0], runtime: "research" as const };
  const lifecycle = createModelLifecycle(() => {
    throw new Error("不得启动进程");
  });
  try {
    expect(() => lifecycle.start(model, "test", "cpu")).toThrow("尚无兼容的运行适配器");
  } finally {
    lifecycle.close();
  }
});

test("Qwen 对话校验角色和文本，并支持工作流文本输出", async () => {
  const { readChatMessages } = await import("../src/modules/local-models/qwen-chat.ts");
  const { splitQwenOutput } = await import("../../shared/qwen-chat.ts");
  const { createModelWorkflow } = await import("../src/modules/local-models/workflow.ts");
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  const messages = [
    { role: "user", content: "你好" },
    { role: "assistant", content: "你好" },
    { role: "user", content: "继续" },
  ];
  expect(readChatMessages(encode({ messages }), "application/json")).toEqual(messages);
  expect(() =>
    readChatMessages(
      encode({ messages: [{ role: "assistant", content: "你好" }] }),
      "application/json",
    ),
  ).toThrow();
  expect(() =>
    readChatMessages(encode({ messages: messages.slice(0, 2) }), "application/json"),
  ).toThrow();
  const workflow = createModelWorkflow(
    "qwen3-1-7b-q4-k-m",
    ["text/plain", "application/json"],
    false,
  );
  expect(workflow.definition.formats).toContain("text");
  expect(workflow.represent({ response: "回答" }, "text").text).toBe("回答");
  expect(splitQwenOutput("普通回答")).toEqual({ thinking: "", response: "普通回答" });
  expect(splitQwenOutput("<think>过程")).toEqual({ thinking: "过程", response: "" });
  expect(splitQwenOutput("<think>过程</think>\n答案")).toEqual({
    thinking: "过程",
    response: "答案",
  });
});

test("刷新恢复按本地模型实例停止，不结束同名替换进程", async () => {
  const lifecycle = createModelLifecycle(() =>
    spawn(
      process.execPath,
      [
        "-e",
        "console.log('READY');process.stdin.resume();process.stdin.once('end',()=>process.exit(0))",
      ],
      {
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      },
    ),
  );
  const model = LOCAL_MODELS[0];
  try {
    lifecycle.start(model, "test", "cpu");
    const first = lifecycle.status(model.id).instance;
    if (!first) throw new Error("模型进程缺少实例 ID");
    lifecycle.stop(model.id, first);
    for (let i = 0; i < 100 && lifecycle.busy(); i++) await Bun.sleep(20);
    expect(lifecycle.busy()).toBe(false);
    lifecycle.start(model, "test", "cpu");
    const next = lifecycle.status(model.id).instance;
    if (!next) throw new Error("模型进程缺少实例 ID");
    expect(next).not.toBe(first);
    expect(() => lifecycle.stop(model.id, first)).toThrow("实例已变化");
    expect(lifecycle.busy()).toBe(true);
    lifecycle.stop(model.id, next);
    for (let i = 0; i < 100 && lifecycle.busy(); i++) await Bun.sleep(20);
    expect(lifecycle.busy()).toBe(false);
  } finally {
    lifecycle.close();
  }
});

test("Sakura Qwen3 uses the user-only beta template and its own IQ4_XS file", () => {
  const models = LOCAL_MODELS.filter((model) => model.port === 23632);
  expect(models).toHaveLength(1);
  const model = models[0];
  expect(model?.files[0]?.name).toBe("sakura-14b-qwen3-v2.0beta1-iq4xs.gguf");
  expect(translationPrefix(model?.translationProfile)).toBe(
    "<|im_start|>user\n将下面的日文文本翻译成中文：",
  );
  expect(translationPrefix("galtransl-v4")).toStartWith("<|im_start|>system\n");
});

test.each(["galtransl-v4", "sakura-v2-beta1"])(
  "%s accepts UTF-8 paragraphs and exposes plain translations",
  async (profile) => {
    const model = LOCAL_MODELS.find((item) => item.translationProfile === profile);
    if (!model) throw new Error("Missing translation model");
    const inputs: string[] = [];
    const server = startModelServer(
      model.id,
      0,
      async (bytes) => {
        inputs.push(new TextDecoder().decode(bytes));
        return { translation: "早上好。\n再见。" };
      },
      model.inputTypes,
      "cuda",
      false,
    );
    const url = new URL("/workflow/jobs", server.url);
    const submit = (body: string, type = "text/plain;charset=UTF-8") =>
      fetch(url, { method: "POST", headers: { "Content-Type": type }, body });
    try {
      expect((await submit("  \n")).status).toBe(400);
      expect((await submit("x", "image/png")).status).toBe(415);
      expect((await submit("日".repeat(12000))).status).toBe(413);
      const original = "おはよう。\nさようなら。";
      const response = await submit(original);
      expect(response.status).toBe(202);
      const { id } = await response.json();
      const path = new URL("/workflow/jobs/" + id, server.url);
      path.searchParams.set("format", "text");
      for (let i = 0; i < 20 && (await (await fetch(path)).json()).status !== "completed"; i++)
        await Bun.sleep(5);
      expect((await (await fetch(path)).json()).output.text).toBe("早上好。\n再见。");
      path.searchParams.set("format", "tags");
      expect((await fetch(path)).status).toBe(400);
      expect(inputs).toEqual([original]);
    } finally {
      await server.stop(true);
    }
  },
);
