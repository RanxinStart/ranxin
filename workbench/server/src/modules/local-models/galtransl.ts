import { getLlama, LlamaCompletion, LlamaLogLevel } from "node-llama-cpp";

const system =
  "你是视觉小说翻译助手。将日语自然准确地译成简体中文，结合上下文判断人称和使役、被动关系，保留原文的换行与符号，只输出译文。";
const instruction =
  "参考以下术语表（可为空，格式为src->dst #备注）：\n\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n";
export async function createTranslator(modelPath: string, cuda: boolean) {
  const llama = await getLlama({
    gpu: cuda ? "cuda" : false,
    build: "never",
    skipDownload: true,
    progressLogs: false,
    logLevel: LlamaLogLevel.error,
  });
  try {
    if (cuda && llama.gpu !== "cuda") throw new Error("CUDA 不可用，请切换到 CPU");
    const model = await llama.loadModel({ modelPath, gpuLayers: cuda ? "max" : 0 });
    const context = await model.createContext({ contextSize: 4096, sequences: 1 });
    const sequence = context.getSequence();
    const completion = new LlamaCompletion({ contextSequence: sequence });
    const prefix = model.tokenize(
      "<|im_start|>system\n" + system + "<|im_end|>\n<|im_start|>user\n" + instruction,
      true,
    );
    const suffix = model.tokenize("<|im_end|>\n<|im_start|>assistant\n", true);
    return {
      async infer(bytes: Uint8Array) {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).trim();
        const prompt = [...prefix, ...model.tokenize(text, false), ...suffix];
        if (prompt.length > 2048) throw new RangeError("原文过长，请分段翻译");
        await sequence.clearHistory();
        const { response, metadata } = await completion.generateCompletionWithMeta(prompt, {
          temperature: 0.2,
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
