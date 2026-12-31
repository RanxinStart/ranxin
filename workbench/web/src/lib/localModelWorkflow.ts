import {
  describeModelWorkflow,
  type LocalModel,
  MAX_MODEL_INPUT,
  type ModelWorkflowDefinition,
  type WorkflowFormat,
  type WorkflowOutput,
} from "../../../shared/local-models";

import { type MossCanvasChoice, resolveMossCanvas } from "../../../shared/mossCanvas";

export const endpoint = (model: LocalModel) => `http://127.0.0.1:${model.port}`;
export const workflowFor = (model: LocalModel) =>
  describeModelWorkflow(model.id, model.inputTypes, model.runtime === "wd-tagger");

export type ModelJob = {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  result?: unknown;
  output?: WorkflowOutput;
  partial?: string;
  error?: string;
};

export function streamModelJob(
  model: LocalModel,
  id: string,
  signal: AbortSignal,
  onUpdate: (job: ModelJob) => void,
): Promise<ModelJob> {
  return new Promise((resolve, reject) => {
    const source = new EventSource(
      `${endpoint(model)}/workflow/jobs/${encodeURIComponent(id)}/events`,
    );
    const close = () => {
      source.close();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      close();
      reject(new DOMException("已取消", "AbortError"));
    };
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    source.onmessage = (event) => {
      try {
        const job = JSON.parse(event.data) as ModelJob;
        if (job.id !== id || !["queued", "running", "completed", "failed"].includes(job.status))
          throw new Error("无效的任务状态");
        onUpdate(job);
        if (job.status === "completed" || job.status === "failed") {
          close();
          resolve(job);
        }
      } catch (error) {
        close();
        reject(error);
      }
    };
    source.onerror = () => {
      close();
      reject(new Error("流式连接中断"));
    };
  });
}

async function jsonResponse(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 404 && data?.error === "接口不存在") {
      throw new Error("正在运行的模型服务版本较旧。请从模型列表停止后重新启动。");
    }
    throw new Error(
      typeof data?.error === "string" ? data.error : `模型服务请求失败（HTTP ${response.status}）`,
    );
  }
  return data;
}

export async function readWorkflowDefinition(
  model: LocalModel,
  signal?: AbortSignal,
): Promise<ModelWorkflowDefinition> {
  const path = workflowFor(model).paths.view;
  const data = await jsonResponse(await fetch(`${endpoint(model)}${path}`, { signal }));
  if (
    data?.id !== model.id ||
    data.version !== 1 ||
    !Array.isArray(data.stages) ||
    !Array.isArray(data.formats)
  ) {
    throw new Error("当前模型服务未提供兼容的工作流接口。");
  }
  if (
    (model.runtime === "qwen-chat" || model.runtime === "lfm-chat") &&
    data.qwenStreamProtocol !== 1
  )
    throw new Error("模型服务版本较旧，请停止后重新启动模型服务。");
  return data;
}

export async function submitModelFile(
  model: LocalModel,
  file: File,
  signal?: AbortSignal,
  canvas?: MossCanvasChoice,
) {
  if (!file.size || file.size > MAX_MODEL_INPUT)
    throw new Error("请选择非空、且不超过 16 MiB 的文件。");
  const type = file.type || "application/octet-stream";
  if (!model.inputTypes.includes(type))
    throw new Error(`该模型接受 ${model.inputTypes.join("、")}。`);
  const url = new URL(workflowFor(model).paths.submit, endpoint(model));
  if (canvas) {
    if (model.runtime !== "moss") throw new Error("只有 MOSS 生图工作流支持设置画布");
    resolveMossCanvas(canvas);
    url.searchParams.set("resolution", canvas.resolution);
    url.searchParams.set("ratio", canvas.ratio);
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": type },
    body: file,
    signal,
  });
  const data = await jsonResponse(response);
  if (typeof data?.id !== "string") throw new Error("模型服务未返回有效任务编号。");
  return data.id as string;
}

export async function readModelJob(
  model: LocalModel,
  id: string,
  signal?: AbortSignal,
  format: WorkflowFormat = "json",
): Promise<ModelJob> {
  const path = workflowFor(model).paths.result.replace("{id}", encodeURIComponent(id));
  const data = await jsonResponse(
    await fetch(`${endpoint(model)}${path}?format=${format}`, { signal }),
  );
  if (data?.id !== id || !["queued", "running", "completed", "failed"].includes(data.status)) {
    throw new Error("模型服务返回了无效任务状态。");
  }
  return data;
}
