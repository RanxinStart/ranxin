import { execFile, spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { LOCAL_MODELS } from "../../../../shared/local-models.ts";
import {
  defaultMossCanvas,
  type MossCanvasSize,
  resolveMossCanvas,
} from "../../../../shared/mossCanvas.ts";
import { verifyModelFile } from "./download.ts";
import hashes from "./moss-runtime.json" with { type: "json" };

const worker = fileURLToPath(new URL("./moss-worker.mjs", import.meta.url));
const archive = LOCAL_MODELS.find((model) => model.runtime === "moss")?.files.find((file) =>
  file.name.endsWith(".zip"),
);

// Called only after serve.ts has verified all five pinned downloads.
export async function createMoss(
  directory: string,
  profile = { threads: 10, vram: 3072, duty: 80, priority: 10 },
) {
  if (!archive || process.platform !== "win32" || process.arch !== "x64")
    throw new Error("MOSS 需要 Windows x64 CUDA 12 环境");
  const lib = await mkdtemp(join(tmpdir(), "ranxin-moss-"));
  const close = () => rm(lib, { recursive: true, force: true, maxRetries: 3 });
  const output = join(lib, "image.png");
  function execute(input?: Uint8Array, canvas?: MossCanvasSize) {
    return new Promise<void>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        [
          worker,
          lib,
          directory,
          ...(input ? [output, JSON.stringify(profile), JSON.stringify(canvas)] : []),
        ],
        {
          windowsHide: true,
          stdio: ["pipe", "pipe", "ignore"],
          timeout: input ? 30 * 60_000 : 60_000,
          killSignal: "SIGKILL",
          env: {
            ...process.env,
            PATH: [
              lib,
              process.env.CUDA_PATH && join(process.env.CUDA_PATH, "bin"),
              process.env.PATH,
            ]
              .filter(Boolean)
              .join(";"),
          },
        },
      );
      createInterface({ input: child.stdout }).on("line", (line) => {
        if (/^STEP \d+ \d+$/.test(line)) console.log(line);
      });
      child.stdin.on("error", () => {});
      child.stdin.end(input);
      child.once("error", reject);
      child.once("close", (code) =>
        code === 0
          ? resolve()
          : reject(
              new Error(
                code === 12
                  ? "未检测到 CUDA0，请检查 CUDA 12 运行库与 NVIDIA 驱动"
                  : "MOSS 原生推理失败，请检查 CUDA 12、显存和模型文件",
              ),
            ),
      );
    });
  }
  try {
    const tar = join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe");
    await promisify(execFile)(
      tar,
      ["-xf", join(directory, archive.name), "-C", lib, ...Object.keys(hashes)],
      { windowsHide: true, timeout: 120000 },
    );
    for (const [name, hash] of Object.entries(hashes)) {
      if (!(await verifyModelFile(join(lib, name), hash))) throw new Error("MOSS 原生库校验失败");
    }
    await execute();
  } catch (error) {
    await close();
    throw error;
  }
  return {
    async infer(
      input: Uint8Array,
      _contentType: string,
      canvas = resolveMossCanvas(defaultMossCanvas),
    ) {
      try {
        await execute(input, canvas);
        const png = await readFile(output);
        if (
          png.length < 33 ||
          png.length > 5 * 1024 * 1024 ||
          png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
          png.readUInt32BE(16) !== canvas.width ||
          png.readUInt32BE(20) !== canvas.height
        )
          throw new Error("MOSS 输出 PNG 无效");
        return { png: png.toString("base64"), ...canvas, seed: 42 };
      } finally {
        await rm(output, { force: true });
      }
    },
    close,
  };
}
