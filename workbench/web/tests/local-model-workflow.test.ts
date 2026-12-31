import { expect, test } from "bun:test";
import { LOCAL_MODELS } from "../../shared/local-models.ts";
import { modelResultName } from "../src/components/local-models/modelResult.ts";
import { streamModelJob, workflowFor } from "../src/lib/localModelWorkflow.ts";

test("对话流逐条更新并在结束或取消时关闭连接", async () => {
  const model = LOCAL_MODELS.find((item) => item.runtime === "qwen-chat");
  if (!model) throw new Error("Qwen model missing");
  const original = globalThis.EventSource;
  let current: FakeEventSource;
  class FakeEventSource {
    onmessage?: (event: { data: string }) => void;
    onerror?: () => void;
    closed = false;
    constructor(readonly url: string) {
      current = this;
    }
    close() {
      this.closed = true;
    }
    send(value: unknown) {
      this.onmessage?.({ data: JSON.stringify(value) });
    }
  }
  globalThis.EventSource = FakeEventSource as unknown as typeof EventSource;
  try {
    const received: string[] = [];
    const abort = new AbortController();
    const done = streamModelJob(model, "abc", abort.signal, (job) =>
      received.push(job.partial ?? job.status),
    );
    current!.send({ id: "abc", status: "running", partial: "你" });
    current!.send({ id: "abc", status: "running", partial: "你好" });
    current!.send({ id: "abc", status: "completed", result: { response: "你好" } });
    expect((await done).status).toBe("completed");
    expect(received).toEqual(["你", "你好", "completed"]);
    expect(current!.closed).toBe(true);
    const cancel = new AbortController();
    const pending = streamModelJob(model, "abc", cancel.signal, () => {});
    cancel.abort();
    await expect(pending).rejects.toThrow();
    expect(current!.closed).toBe(true);
  } finally {
    globalThis.EventSource = original;
  }
});

test("the UI reads the same fixed endpoint contract as the model service", () => {
  const model = LOCAL_MODELS.find(({ runtime }) => runtime === "wd-tagger");
  if (!model) throw new Error("WD model missing");
  const workflow = workflowFor(model);
  expect(workflow.paths).toEqual({
    view: "/workflow",
    submit: "/workflow/jobs",
    result: "/workflow/jobs/{id}",
  });
  expect(workflow.stages.map(({ id }) => id)).toEqual(["file", "model", "output"]);
  expect(workflow.stages[2]?.name).toBe("中文标签转换");
  expect(workflow.formats).toEqual(["json", "tags", "csv"]);
});

test("Qwen 和 LFM3 使用独立端口及文本对话工作流", () => {
  const qwen = LOCAL_MODELS.find((item) => item.runtime === "qwen-chat");
  const lfm = LOCAL_MODELS.find((item) => item.runtime === "lfm-chat");
  if (!qwen || !lfm) throw new Error("缺少对话模型");
  expect(qwen.id).not.toBe(lfm.id);
  expect(qwen.port).not.toBe(lfm.port);
  expect(workflowFor(lfm).stages[0]?.name).toBe("对话内容");
  expect(workflowFor(lfm).formats).toEqual(["text", "json"]);
  expect(workflowFor(lfm).qwenStreamProtocol).toBe(1);
});

test("MOSS describes an image prompt instead of a translation", () => {
  const model = LOCAL_MODELS.find((m) => m.runtime === "moss");
  if (!model) throw new Error("Missing MOSS");
  expect(workflowFor(model).stages.map((s) => s.name)).toEqual([
    "画面提示词",
    "生成画布",
    "模型推理",
    "PNG 插画",
  ]);
  expect(workflowFor(model).maxBytes).toBe(4096);
});

test.each(["galtransl-v4", "sakura-v2-beta1"])(
  "%s uses Japanese text and a plain Chinese output by default",
  (profile) => {
    const model = LOCAL_MODELS.find((entry) => entry.translationProfile === profile);
    if (!model) throw new Error("Missing translation model");
    expect(workflowFor(model).formats).toEqual(["text", "json"]);
    expect(workflowFor(model).inputTypes).toEqual(["text/plain"]);
    expect(workflowFor(model).stages[0]?.name).toBe("日文原文");
  },
);

test("model output uses recognizable fixed names without literal server IDs becoming paths", () => {
  expect(modelResultName("moss-image-sft", "12345678-90ab", "png")).toBe(
    "moss-image-sft-12345678.png",
  );
  expect(modelResultName("wd-swinv2-tagger-v3", "../../../../", "csv")).toBe(
    "wd-swinv2-tagger-v3-output.csv",
  );
});
