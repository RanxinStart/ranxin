import { LOCAL_MODEL_PORTS } from "./ports.js";

export type LocalModel = {
  id: string;
  name: string;
  purpose: string;
  source: string;
  revision: string;
  runtime: "wd-tagger" | "galtransl" | "external";
  translationProfile?: "galtransl-v4" | "sakura-v2-beta1";
  inputTypes: readonly string[];
  license: string;
  resourceEstimate: string;
  port: number;
  files: readonly { name: string; size: string; bytes: number; sha256: string }[];
};

export const LOCAL_MODELS: readonly LocalModel[] = [
  {
    id: "wd-swinv2-tagger-v3",
    name: "WD SwinV2 Tagger V3",
    purpose: "为插画生成 Danbooru 风格的画面标签、角色标签和内容分级。",
    source: "https://huggingface.co/SmilingWolf/wd-swinv2-tagger-v3",
    revision: "627aef95638667ddcaa3ac8ae625e88ea5b02f51",
    runtime: "wd-tagger",
    inputTypes: ["image/jpeg", "image/png", "image/webp"],
    license: "Apache-2.0",
    resourceEstimate:
      "小批量显存估计约 1–2 GB。按 200 W、20 张/秒估算，1 万张约耗显卡用电 0.028 度，待本机实测。",
    port: LOCAL_MODEL_PORTS.wdTagger,
    files: [
      {
        name: "model.onnx",
        size: "467 MB",
        bytes: 467_460_978,
        sha256: "e6774bff34d43bd49f75a47db4ef217dce701c9847b546523eb85ff6dbba1db1",
      },
      {
        name: "selected_tags.csv",
        size: "308 KB",
        bytes: 308_468,
        sha256: "298633d94d0031d2081c0893f29c82eab7f0df00b08483ba8f29d1e979441217",
      },
    ],
  },
  {
    id: "galtransl-v4-4b-q6",
    name: "GalTransl v4 4B Q6_K",
    purpose: "日文翻译为简体中文，适合视觉小说和游戏对白。每次提交独立翻译。",
    source: "https://huggingface.co/SakuraLLM/GalTransl-v4-4B-2601",
    revision: "d56c8770a37d93b2bd408a13ddd24d55c53f8578",
    runtime: "galtransl",
    translationProfile: "galtransl-v4",
    inputTypes: ["text/plain"],
    license: "CC BY-NC-SA 4.0（禁止商用）",
    resourceEstimate: "建议 6 GB 显存，支持 CUDA 或 CPU。上下文 4096 tokens，包含指令、原文和译文。",
    port: LOCAL_MODEL_PORTS.galTransl,
    files: [{
      name: "Galtransl-v4-4B-2601.gguf", size: "3.31 GB", bytes: 3_306_256_992,
      sha256: "875d5f1f44981fce3c99a032c180cb0d66563bdd39aa27c0ee6a17676bc9e2cd",
    }],
  },
  {
    id: "sakura-14b-v2-beta1-iq4xs",
    name: "Sakura 14B IQ4_XS · Qwen3 v2.0 beta1",
    purpose: "日文轻小说翻译为简体中文。每次提交独立翻译。",
    source: "https://huggingface.co/SakuraLLM/Sakura-14B-Qwen3-v2.0beta1-GGUF",
    revision: "9f7a7de1a1d6a7cba69c8cbc9b8c781b3fe49a7b",
    runtime: "galtransl",
    translationProfile: "sakura-v2-beta1",
    inputTypes: ["text/plain"],
    license: "CC BY-NC-SA 4.0（禁止商用）",
    resourceEstimate: "CUDA 按可用显存分配模型层，其余层使用 CPU。上下文 4096 tokens。建议先停止其他大模型。",
    port: LOCAL_MODEL_PORTS.sakura14b,
    files: [{
      name: "sakura-14b-qwen3-v2.0beta1-iq4xs.gguf",
      size: "8.18 GB",
      bytes: 8_180_360_480,
      sha256: "5598266d5de45630227c9dff0d231a43378485863e9513cc5719dbb2722b5bf0",
    }],
  },
];

export type ModelDownload = {
  state: "verifying" | "downloading" | "cancelling" | "cancelled" | "completed" | "failed";
  bytes: number;
  totalBytes: number;
  file?: string;
  error?: string;
};
export type ModelServiceStatus = {
  state: "stopped" | "starting" | "ready" | "stopping" | "failed";
  instance?: string;
  error?: string;
};
export type LocalModelStatus = {
  id: string;
  directory: string;
  files: { name: string; present: boolean }[];
  download?: ModelDownload;
  service?: ModelServiceStatus;
  runtimeAvailable?: boolean;
};

export const modelDownloadActive = (download?: ModelDownload) =>
  download?.state === "downloading" || download?.state === "verifying" || download?.state === "cancelling";

export const MODEL_API_PROTOCOL = "ranxin-local-model-v1";
export const MAX_MODEL_INPUT = 16 * 1024 * 1024;

export type WorkflowFormat = "json" | "tags" | "csv" | "text";
export type WorkflowOutput = { text: string; extension: WorkflowFormat | "txt"; mime: string };
export type ModelWorkflowDefinition = ReturnType<typeof describeModelWorkflow>;

export function describeModelWorkflow(id: string, inputTypes: readonly string[], chineseTags: boolean) {
  const translation = LOCAL_MODELS.some(model=>model.id===id && model.runtime==="galtransl");
  return {
    id,
    version: 1,
    inputTypes,
    maxBytes: translation ? 32 * 1024 : MAX_MODEL_INPUT,
    paths: { view: "/workflow", submit: "/workflow/jobs", result: "/workflow/jobs/{id}" },
    stages: [
      { id: "file", name: translation ? "日文原文" : "文件输入", detail: translation ? "同段共享上下文，不保留上次对话" : "接收本地文件的原始内容" },
      { id: "model", name: "模型推理", detail: "进入本地模型的任务队列" },
      {
        id: "output",
        name: translation ? "简体中文" : chineseTags ? "中文标签转换" : "结果输出",
        detail: translation ? "可复制或保存译文" : chineseTags ? "离线转换分级、普通标签和角色标签" : "返回模型的 JSON 结果",
      },
    ],
    formats: (translation ? ["text","json"] : chineseTags ? ["json", "tags", "csv"] : ["json"]) as WorkflowFormat[],
  };
}
