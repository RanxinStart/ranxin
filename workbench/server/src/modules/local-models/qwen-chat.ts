import { getLlama, LlamaCompletion, LlamaLogLevel } from "node-llama-cpp";
import { splitQwenOutput } from "../../../../shared/qwen-chat.ts";

export function readChatMessages(bytes: Uint8Array, contentType: string) {
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  const messages: unknown =
    contentType === "application/json"
      ? JSON.parse(raw)?.messages
      : [{ role: "user", content: raw }];
  if (
    !Array.isArray(messages) ||
    !messages.length ||
    messages.length > 39 ||
    messages.length % 2 !== 1
  )
    throw new Error("对话消息数量无效");
  return messages.map((message, i) => {
    if (
      !message ||
      typeof message !== "object" ||
      message.role !== (i % 2 === 0 ? "user" : "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim()
    )
      throw new Error("对话消息格式无效");
    return { role: message.role as "user" | "assistant", content: message.content.trim() };
  });
}

export async function createQwenChat(
  modelPath: string,
  cuda: boolean,
  threads: number,
  family: "qwen" | "lfm" = "qwen",
) {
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
    const context = await model.createContext({ contextSize: 4096, sequences: 1, threads });
    const sequence = context.getSequence();
    const completion = new LlamaCompletion({ contextSequence: sequence });
    const end = model.tokenize("<|im_end|>\n", true);
    const stops = ["<|im_end|>", "<|im_start|>"].map((marker) => model.tokenize(marker, true));
    return {
      async infer(
        bytes: Uint8Array,
        contentType: string,
        _canvas?: unknown,
        onChunk?: (text: string) => void,
      ) {
        const messages = readChatMessages(bytes, contentType);
        const options =
          contentType === "application/json" ? JSON.parse(new TextDecoder().decode(bytes)) : {};
        if (options.thinking !== undefined && typeof options.thinking !== "boolean")
          throw new Error("思考模式参数无效");
        const thinking = options.thinking === true;
        const suffix = model.tokenize(
          family === "lfm"
            ? thinking
              ? "<|im_start|>assistant\n<think>"
              : "<|im_start|>assistant\n<think></think>"
            : thinking
              ? "<|im_start|>assistant\n<think>\n"
              : "<|im_start|>assistant\n<think>\n\n</think>\n\n",
          true,
        );
        const prompt = (family === "lfm" ? model.tokenize("<|startoftext|>", true) : [])
          .concat(
            messages.flatMap(({ role, content }) => [
              ...model.tokenize(`<|im_start|>${role}\n`, true),
              ...model.tokenize(content, false),
              ...end,
            ]),
          )
          .concat(suffix);
        if (prompt.length > 3072) throw new RangeError("输入过长，请缩短后重试");
        await sequence.clearHistory();
        if (thinking) onChunk?.("<think>\n");
        const { response } = await completion.generateCompletionWithMeta(prompt, {
          temperature: family === "lfm" ? 0.1 : thinking ? 0.6 : 0.7,
          topP: family === "lfm" ? 1 : thinking ? 0.95 : 0.8,
          topK: family === "lfm" ? 50 : 20,
          ...(family === "lfm" ? { repeatPenalty: { penalty: 1.1 } } : {}),
          maxTokens: 1023,
          onTextChunk: (text) => onChunk?.(text),
          customStopTriggers: stops,
          disableContextShift: true,
          signal: AbortSignal.timeout(300_000),
        });
        const result = splitQwenOutput(thinking ? `<think>\n${response}` : response);
        if (!result.response.trim()) throw new Error("模型未生成最终回复，请缩短问题后重试");
        return {
          response: result.response.trim(),
          ...(thinking ? { thinking: result.thinking } : {}),
        };
      },
      close: () => llama.dispose(),
    };
  } catch (error) {
    await llama.dispose();
    throw error;
  }
}
