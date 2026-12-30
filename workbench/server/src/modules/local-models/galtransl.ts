import { getLlama, LlamaCompletion, LlamaLogLevel } from "node-llama-cpp";
import type { LocalModel } from "../../../../shared/local-models.ts";

const system =
  "你是视觉小说翻译助手。将日语自然准确地译成简体中文，结合上下文判断人称和使役、被动关系，保留原文的换行与符号，只输出译文。";
const instruction =
  "参考以下术语表（可为空，格式为src->dst #备注）：\n\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n";
export function translationPrefix(profile: LocalModel["translationProfile"]) {
  if (profile === "sakura-v2-beta1") return "<|im_start|>user\n将下面的日文文本翻译成中文：";
  return `<|im_start|>system\n${system}<|im_end|>\n<|im_start|>user\n${instruction}`;
}

export async function createTranslator(
  modelPath: string,
  cuda: boolean,
  profile: LocalModel["translationProfile"],
  policy = { threads: 10, vram: 3072 },
) {
  const sakura = profile === "sakura-v2-beta1";
  const contextSize = 4096;
  const llama = await getLlama({
    gpu: cuda ? "cuda" : false,
    build: "never",
    skipDownload: true,
    progressLogs: false,
    logLevel: LlamaLogLevel.error,
  });
  try {
    if (cuda && llama.gpu !== "cuda") throw new Error("CUDA 不可用，请切换到 CPU");
    // The Windows CUDA context may report more free memory than the desktop has available.
    // Budget 180 MiB per layer, with extra headroom on 12 GiB desktop cards.
    const maxLayers =
      cuda && sakura
        ? Math.max(1, Math.floor(((await llama.getVramState()).free / 2 ** 20 - policy.vram) / 360))
        : undefined;
    const model = await llama.loadModel({
      modelPath,
      gpuLayers: !cuda
        ? 0
        : sakura
          ? { min: 1, max: maxLayers, fitContext: { contextSize } }
          : "max",
    });
    const context = await model.createContext({
      contextSize,
      sequences: 1,
      batchSize: sakura ? 128 : undefined,
      threads: policy.threads,
    });
    const sequence = context.getSequence();
    const completion = new LlamaCompletion({ contextSequence: sequence });
    const prefix = model.tokenize(translationPrefix(profile), true);
    const suffix = model.tokenize("<|im_end|>\n<|im_start|>assistant\n", true);
    // Stop at a ChatML turn boundary even if the model continues generating.
    const customStopTriggers = sakura
      ? ["<|im_end|>", "<|im_start|>"].map((marker) => model.tokenize(marker, true))
      : undefined;
    return {
      async infer(bytes: Uint8Array) {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim();
        const prompt = [...prefix, ...model.tokenize(text, false), ...suffix];
        if (prompt.length > 2048) throw new RangeError("原文过长，请分段翻译");
        await sequence.clearHistory();
        const { response, metadata } = await completion.generateCompletionWithMeta(prompt, {
          temperature: 0.2,
          customStopTriggers,
          topP: 0.9,
          maxTokens: 2047,
          disableContextShift: true,
          signal: AbortSignal.timeout(300_000),
        });
        if (metadata.stopReason === "maxTokens") throw new RangeError("译文过长，请分段翻译");
        if (!response.trim()) throw new Error("译文为空");
        return { translation: response.trim() };
      },
      close: () => llama.dispose(),
    };
  } catch (error) {
    await llama.dispose();
    throw error;
  }
}
