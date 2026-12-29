import { LOCAL_MODEL_PORTS } from "./ports.js";

export type LocalModel = {
  id: string;
  name: string;
  purpose: string;
  source: string;
  revision: string;
  runtime: "wd-tagger" | "galtransl" | "moss" | "external";
  translationProfile?: "galtransl-v4" | "sakura-v2-beta1";
  inputTypes: readonly string[];
  license: string;
  resourceEstimate: string;
  port: number;
  files: readonly { name: string; size: string; bytes: number; sha256: string }[];
};

const mossFiles = [
  {
    "name": "model_index.json",
    "size": "1 KB",
    "bytes": 412,
    "sha256": "ca80b1f562a506e0eb24afb1acb464fb583163e3c240c04e4bc69fea090db173"
  },
  {
    "name": "pipeline_moss_image.py",
    "size": "25 KB",
    "bytes": 25060,
    "sha256": "1dac1aca9feb1bfdfc727a401e4b67d61a505d3190706d1b7d2d784f88678b31"
  },
  {
    "name": "scheduler/pipeline_moss_image.py",
    "size": "25 KB",
    "bytes": 25060,
    "sha256": "1dac1aca9feb1bfdfc727a401e4b67d61a505d3190706d1b7d2d784f88678b31"
  },
  {
    "name": "scheduler/scheduler_config.json",
    "size": "1 KB",
    "bytes": 494,
    "sha256": "707322832cc507dfb8c51c0e0cd04d44ee2d30a9b036b6f3c47d6c17aa71adf0"
  },
  {
    "name": "text_encoder/config.json",
    "size": "3 KB",
    "bytes": 2813,
    "sha256": "b31ee18a242bcfcccbe740f825f6b1d3ae231b0655eeecb5de3e98d504b7d68c"
  },
  {
    "name": "text_encoder/model-00001-of-00004.safetensors",
    "size": "4973.9 MB",
    "bytes": 4973910744,
    "sha256": "abfaa3d3a8612508c85ee8f6da9c734b862f10298b903765c4ad384177c32b0b"
  },
  {
    "name": "text_encoder/model-00002-of-00004.safetensors",
    "size": "4988.4 MB",
    "bytes": 4988364288,
    "sha256": "9112637fa6bf4d07bafd6ae268852b18d3d0c1242f4ee901c5579006e5bd4894"
  },
  {
    "name": "text_encoder/model-00003-of-00004.safetensors",
    "size": "4954.2 MB",
    "bytes": 4954202112,
    "sha256": "956f1ef51d0cfe610b0d22987c0b7821c36e3ce228abceccef523518bcf079dc"
  },
  {
    "name": "text_encoder/model-00004-of-00004.safetensors",
    "size": "1869.0 MB",
    "bytes": 1869001848,
    "sha256": "9e21d20e8adde88c3e0b65d4a0d251f143d98ee9d52db36b4348361091e4e208"
  },
  {
    "name": "text_encoder/model.safetensors.index.json",
    "size": "64 KB",
    "bytes": 64641,
    "sha256": "0af6fa3fa36ba8dcbb6b7ad0325a36c5b1b69862a9a1f1486b1b80385bd8f5ee"
  },
  {
    "name": "tokenizer/chat_template.jinja",
    "size": "8 KB",
    "bytes": 7756,
    "sha256": "a4aee8afcf2e0711942cf848899be66016f8d14a889ff9ede07bca099c28f715"
  },
  {
    "name": "tokenizer/tokenizer.json",
    "size": "20.0 MB",
    "bytes": 19989325,
    "sha256": "06b9509352d2af50381ab2247e083b80d32d5c0aba91c272ca9ff729b6a0e523"
  },
  {
    "name": "tokenizer/tokenizer_config.json",
    "size": "2 KB",
    "bytes": 1123,
    "sha256": "bee8eba30f0eb4af73c0fe2cd06d0f89b657d7819941c438157ec42f7c80ea87"
  },
  {
    "name": "transformer/config.json",
    "size": "1 KB",
    "bytes": 240,
    "sha256": "3291c3a1c7adc22b8182a0de25ca8ec97474d72715ce84adbab09cc0be24f666"
  },
  {
    "name": "transformer/diffusion_pytorch_model-00001-of-00003.safetensors",
    "size": "4992.0 MB",
    "bytes": 4991978016,
    "sha256": "e40d3444940a0b0fd7cd45ba7959a5bd3d5efd7ddf87aae5ce4d87ce8aa03d01"
  },
  {
    "name": "transformer/diffusion_pytorch_model-00002-of-00003.safetensors",
    "size": "4983.1 MB",
    "bytes": 4983137016,
    "sha256": "d106da790ec2924ffd8af04b4ffa8f8de281a974b58e55649c3ec596dc8ef033"
  },
  {
    "name": "transformer/diffusion_pytorch_model-00003-of-00003.safetensors",
    "size": "189.5 MB",
    "bytes": 189549184,
    "sha256": "11f637ab17c7093344a6110a1e87ffda8e56558dc55183d8e790222cfcdcf52d"
  },
  {
    "name": "transformer/diffusion_pytorch_model.safetensors.index.json",
    "size": "40 KB",
    "bytes": 40298,
    "sha256": "b609327fc75dbe5080e7e095d8b727d74d728b4f98e8b047133b0082cfa2fb03"
  },
  {
    "name": "transformer/pipeline_moss_image.py",
    "size": "25 KB",
    "bytes": 25060,
    "sha256": "1dac1aca9feb1bfdfc727a401e4b67d61a505d3190706d1b7d2d784f88678b31"
  },
  {
    "name": "vae/config.json",
    "size": "1 KB",
    "bytes": 838,
    "sha256": "cc77f3f0ce0357039c71018dc19edaa4fcceb0c2f7488fdc2b9c0580d6baafa1"
  },
  {
    "name": "vae/diffusion_pytorch_model.safetensors",
    "size": "249.5 MB",
    "bytes": 249521372,
    "sha256": "c3bdf94dc67ec69b30ea9fe1fa8340085679cae64d019f7c7e4a9921f1a7f17a"
  }
] as const;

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
    name: "MOSS-Image SFT",
    purpose: "输入提示词生成 1024 × 576 PNG。单张串行，固定种子 42，逐层卸载。",
    source: "https://huggingface.co/OpenMOSS-Team/MOSS-Image-SFT",
    revision: "f972bd4b4b9e3852133cc5da954d87bc32cd8fb9",
    runtime: "moss",
    inputTypes: ["text/plain"],
    license: "Apache-2.0",
    resourceEstimate: "权重 27.22 GB。需 Python、CUDA 版 PyTorch、Diffusers、Transformers 和 Accelerate。12 GB 显存方案待实测。",
    port: LOCAL_MODEL_PORTS.mossImage,
    files: mossFiles,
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
  const painting = id === "moss-image-sft";
  const translation = LOCAL_MODELS.some(model=>model.id===id && model.runtime==="galtransl");
  return {
    id,
    version: 1,
    inputTypes,
    maxBytes: painting ? 4096 : translation ? 32 * 1024 : MAX_MODEL_INPUT,
    paths: { view: "/workflow", submit: "/workflow/jobs", result: "/workflow/jobs/{id}" },
    stages: [
      { id: "file", name: painting ? "画面提示词" : translation ? "日文原文" : "文件输入", detail: painting ? "描述人物、场景与光线，最多 4096 字节" : translation ? "同段共享上下文，不保留上次对话" : "接收本地文件的原始内容" },
      { id: "model", name: "模型推理", detail: "进入本地模型的任务队列" },
      {
        id: "output",
        name: painting ? "PNG 插画" : translation ? "简体中文" : chineseTags ? "中文标签转换" : "结果输出",
        detail: painting ? "预览并保存 16:9 图片" : translation ? "可复制或保存译文" : chineseTags ? "离线转换分级、普通标签和角色标签" : "返回模型的 JSON 结果",
      },
    ],
    formats: (translation ? ["text","json"] : chineseTags ? ["json", "tags", "csv"] : ["json"]) as WorkflowFormat[],
  };
}
