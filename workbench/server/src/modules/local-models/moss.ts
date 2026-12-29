import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LOCAL_MODELS } from "../../../../shared/local-models.ts";

const worker = fileURLToPath(new URL("./moss.py", import.meta.url));
const pipeline = LOCAL_MODELS.find((model) => model.runtime === "moss")?.files.find(
  (file) => file.name === "pipeline_moss_image.py",
);

export async function createMoss(directory: string) {
  if (!pipeline) throw new Error("未登记 MOSS 管线");
  const venv = fileURLToPath(
    new URL("../../../../../.local/moss-python/Scripts/python.exe", import.meta.url),
  );
  const python = existsSync(venv) ? venv : "python";
  function execute(args: string[], input?: Uint8Array) {
    return new Promise<{ code: number; png: Buffer }>((resolve) => {
      const child = execFile(
        python,
        ["-I", worker, ...args],
        {
          encoding: "buffer",
          windowsHide: true,
          maxBuffer: 4 * 1024 * 1024,
          timeout: input ? 30 * 60_000 : 60_000,
        },
        (error, png) => resolve({ code: error ? Number(error.code) || 1 : 0, png }),
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  }
  const { code } = await execute(["--check"]);
  if (code === 2) throw new Error("MOSS 需要支持 BF16 的 CUDA 设备，请检查驱动和 PyTorch");
  if (code !== 0)
    throw new Error(
      "请检查 .local/moss-python 或系统 Python，需 CUDA PyTorch ≥2.9、Diffusers ≥0.38、Transformers ≥5.3、Accelerate 和 Safetensors",
    );
  const hash = pipeline.sha256;
  return {
    async infer(input: Uint8Array) {
      const { code, png } = await execute([directory, hash], input);
      if (
        code !== 0 ||
        png.length > 4 * 1024 * 1024 ||
        png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
      ) {
        throw new Error("MOSS 未生成有效 PNG");
      }
      return { png: png.toString("base64"), width: 1024, height: 576, seed: 42 };
    },
    async close() {},
  };
}
