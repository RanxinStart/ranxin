import { mossCanvasProtocol } from "./mossCanvas.ts";
import { LOCAL_MODEL_PORTS } from "./ports.js";

export type LocalModel = {
  id: string;
  name: string;
  purpose: string;
  source: string;
  revision: string;
  runtime: "wd-tagger" | "galtransl" | "moss" | "external" | "research" | "qwen-chat" | "lfm-chat";
  translationProfile?: "galtransl-v4" | "sakura-v2-beta1";
  inputTypes: readonly string[];
  license: string;
  resourceEstimate: string;
  port: number;
  files: readonly { name: string; size: string; bytes: number; sha256: string; url?: string }[];
};

const mossFiles = [
  {
    "name": "MOSS-Image-SFT-Q6_K.gguf",
    "bytes": 4553644896,
    "sha256": "122876a8bbb1a03fe748ee278b643641d503da731ed06e3445d17f574b11d7ca",
    "size": "4553.6 MB",
    "url": "https://huggingface.co/leejet/MOSS-Image-SFT-GGUF/resolve/2df0cb525ccf55467c6f8a9ee52fa8310db23b34/MOSS-Image-SFT-Q6_K.gguf"
  },
  {
    "name": "Qwen3.5-9B-Q4_K_M.gguf",
    "bytes": 5680522464,
    "sha256": "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8",
    "size": "5680.5 MB",
    "url": "https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5/Qwen3.5-9B-Q4_K_M.gguf"
  },
  {
    "name": "flux2-vae_small.safetensors",
    "bytes": 249521340,
    "sha256": "d8d52ba036475f5fb07c8b435e176d3d97ebfa82f0d1a1c317f9cc1e25bd013b",
    "size": "249.5 MB",
    "url": "https://huggingface.co/Comfy-Org/MOSS-Image/resolve/2929efe3cdd506c0a430bcfca70a9a8d805cc095/vae/flux2-vae_small.safetensors"
  },
  {
    "name": "tokenizer.json",
    "bytes": 19989325,
    "sha256": "06b9509352d2af50381ab2247e083b80d32d5c0aba91c272ca9ff729b6a0e523",
    "size": "20.0 MB",
    "url": "https://huggingface.co/OpenMOSS-Team/MOSS-Image-Base/resolve/85975793d8b3d432f1b6e27f352abaa4c2a4c0d3/tokenizer/tokenizer.json"
  },
  {
    "name": "sd-master-400a530-bin-win-cuda12-x64.zip",
    "bytes": 469140199,
    "sha256": "5418d1f04722f90dcbe6355371769899b677ada42e02af088ad62c6f86093b54",
    "size": "469.1 MB",
    "url": "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1352-400a530/sd-master-400a530-bin-win-cuda12-x64.zip"
  }
] as const;

export function isTextChat(runtime: LocalModel["runtime"]) {
  return runtime === "qwen-chat" || runtime === "lfm-chat";
}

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
  {
    id: "moss-image-sft",
    name: "MOSS-Image SFT Q6_K",
    purpose: "可选择画幅与分辨率生成 PNG，默认 1024 × 576。单张串行，固定种子 42，权重卸载至 CPU。",
    source: "https://huggingface.co/leejet/MOSS-Image-SFT-GGUF",
    revision: "2df0cb525ccf55467c6f8a9ee52fa8310db23b34",
    runtime: "moss",
    inputTypes: ["text/plain"],
    license: "Apache-2.0",
    resourceEstimate: "模型 10.50 GB + 原生库包 469 MB。Bun FFI，Windows x64，需 CUDA 12。建议单任务运行。",
    port: LOCAL_MODEL_PORTS.mossImage,
    files: mossFiles,
  },
  {
    id: "qwen3-1-7b-q4-k-m",
    name: "Qwen3 1.7B Q4_K_M",
    purpose: "中文及多语言文本对话、摘要和改写；对话上下文由当前工作流窗口维护。",
    source: "https://huggingface.co/ggml-org/Qwen3-1.7B-GGUF",
    revision: "daeb8e2d528a760970442092f6bf1e55c3b659eb",
    runtime: "qwen-chat",
    inputTypes: ["text/plain", "application/json"],
    license: "Apache-2.0",
    resourceEstimate: "估算：Q4 权重约 1.28 GB，建议空闲内存 3–4 GB；可用 CPU 或兼容 GPU，实际占用随上下文变化。假设整机推理平均 50 W，1 小时约 0.05 度；未在本机实测。详见 shared/qwen3-1.7b-research.md。",
    port: LOCAL_MODEL_PORTS.qwen3_17b,
    files: [{ name: "Qwen3-1.7B-Q4_K_M.gguf", size: "1.28 GB", bytes: 1_282_439_264, sha256: "d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5" }],
  },
  {
    id: "lfm3-1-7b-q4-k-m",
    name: "LFM3 1.7B Q4_K_M",
    purpose: "中文及多语言文本对话、摘要和改写，支持流式输出和思考模式。",
    source: "https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF",
    revision: "cd0c74c575b5c416f3011b5b4c298077f26ca8c2",
    runtime: "lfm-chat",
    inputTypes: ["text/plain", "application/json"],
    license: "LFM Open License 1.0（商业使用受年收入门槛限制）",
    resourceEstimate: "Q4 权重 1.10 GB；估算短上下文需约 3–4 GB 空闲内存，具体占用和耗电待本机实测。支持 CPU 和 CUDA。",
    port: LOCAL_MODEL_PORTS.lfm3_17b,
    files: [{ name: "LFM3-1.7B-Q4_K_M.gguf", size: "1.10 GB", bytes: 1_099_627_808, sha256: "3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4" }],
  },
];

export type ModelDownload = {
  state: "verifying" | "downloading" | "cancelling" | "cancelled" | "completed" | "failed";
  bytes: number;
  totalBytes: number;
  file?: string;
  error?: string;
};
export const performanceModes = {
  background: { label:"后台", threads:6, vram:4096, ram:6144, duty:60, priority:19 },
  balanced: { label:"均衡", threads:10, vram:3072, ram:4096, duty:80, priority:10 },
  full: { label:"全速", threads:16, vram:1536, ram:2048, duty:100, priority:0 },
} as const;
export type PerformanceMode = keyof typeof performanceModes;
export function isPerformanceMode(value:unknown):value is PerformanceMode {
  return typeof value==="string" && Object.hasOwn(performanceModes,value);
}
export type MachineSample = {
  at:number; cpu:number|null; cores:number; ram:number; free:number;
  gpu:{name:string; load:number; memory:number; free:number; power:number|null; temperature:number|null}|null;
  cpuDetails?: {
    model: string;
    loads: (number | null)[];
    uptime: number;
    loadAverage: number[] | null;
  };
  gpus?: ({ index: number; fan: number | null; clock: number | null; memoryActivity: number | null } & NonNullable<MachineSample["gpu"]>)[];
};
export type ResourceTask = {
  model:string; mode:PerformanceMode; phase:"load"|"infer"; since:number; reason?:string;
  step?:number; steps?:number;
};
export type ResourceReport = MachineSample & { active?:ResourceTask; waiting:ResourceTask[] };
export type ModelServiceStatus = {
  mode?:PerformanceMode;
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

export function describeModelWorkflow(id: string, inputTypes: readonly string[], chineseTags: boolean, canvasEnabled = id === "moss-image-sft") {
  const painting = id === "moss-image-sft";
  const translation = LOCAL_MODELS.some(model=>model.id===id && model.runtime==="galtransl");
  const chat = LOCAL_MODELS.some(model=>model.id===id && isTextChat(model.runtime));
  return {
    id,
    version: 1,
    ...(chat ? { qwenStreamProtocol: 1 } : {}),
    ...(painting && canvasEnabled ? { canvasProtocol: mossCanvasProtocol } : {}),
    inputTypes,
    maxBytes: painting ? 4096 : translation || chat ? 32 * 1024 : MAX_MODEL_INPUT,
    paths: { view: "/workflow", submit: "/workflow/jobs", result: "/workflow/jobs/{id}" },
    stages: [
      { id: "file", name: painting ? "画面提示词" : translation ? "日文原文" : chat ? "对话内容" : "文件输入", detail: painting ? "描述人物、场景与光线，最多 4096 字节" : translation ? "同段共享上下文，不保留上次对话" : chat ? "当前窗口保留对话上下文" : "接收本地文件的原始内容" },
      ...(painting && canvasEnabled ? [{ id: "canvas", name: "生成画布", detail: "选择清晰度与比例，按实际像素生成" }] : []),
      { id: "model", name: "模型推理", detail: "进入本地模型的任务队列" },
      {
        id: "output",
        name: painting ? "PNG 插画" : translation ? "简体中文" : chat ? "文本回复" : chineseTags ? "中文标签转换" : "结果输出",
        detail: painting ? "预览并保存原尺寸图片" : translation ? "可复制或保存译文" : chineseTags ? "离线转换分级、普通标签和角色标签" : "返回模型的 JSON 结果",
      },
    ],
    formats: (translation || chat ? ["text","json"] : chineseTags ? ["json", "tags", "csv"] : ["json"]) as WorkflowFormat[],
  };
}
