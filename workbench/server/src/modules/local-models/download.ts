import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { link, lstat, mkdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ModelDownload } from "../../../../shared/local-models.ts";

type Artifact = { name: string; bytes: number; sha256: string; url?: string };
type DownloadSource = { source: string; revision: string; files: readonly Artifact[] };

// Fetch large pinned GGUF files in bounded batches, then hash in file order.
async function* ranges(file: Artifact, url: string, signal: AbortSignal, request: typeof fetch) {
  const size = 32 * 1024 * 1024;
  async function part(start: number) {
    const end = Math.min(start + size, file.bytes) - 1;
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      try {
        const res = await request(url, {
          headers: { Range: `bytes=${start}-${end}` },
          signal: AbortSignal.any([signal, AbortSignal.timeout(150_000)]),
        });
        if (
          res.status !== 206 ||
          res.headers.get("content-range") !== `bytes ${start}-${end}/${file.bytes}`
        ) {
          await res.body?.cancel();
          throw new Error(`${file.name} 分段响应异常（HTTP ${res.status}）`);
        }
        const bytes = Buffer.from(await res.arrayBuffer());
        if (bytes.length !== end - start + 1) throw new Error("分段下载不完整");
        return bytes;
      } catch (error) {
        if (attempt >= 3) throw error;
      }
    }
  }
  for (let start = 0; start < file.bytes; start += size * 4) {
    const offsets = [start, start + size, start + size * 2, start + size * 3].filter(
      (x) => x < file.bytes,
    );
    yield* await Promise.all(offsets.map(part));
  }
}

export async function fileInfo(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return null;
    throw error;
  });
}

export async function verifyModelFile(path: string, sha256: string, signal?: AbortSignal) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk);
  return hash.digest("hex") === sha256;
}

export async function downloadModel(
  directory: string,
  model: DownloadSource,
  progress: ModelDownload,
  signal: AbortSignal,
  fetchArtifact = fetch,
) {
  await mkdir(directory, { recursive: true });
  if (!(await lstat(directory)).isDirectory()) throw new Error("模型目标必须是普通目录");
  let verifiedBytes = 0;
  for (const file of model.files) {
    signal.throwIfAborted();
    progress.file = file.name;
    const target = join(directory, file.name);
    const folder = dirname(target);
    if (folder !== directory) {
      await mkdir(folder, { recursive: true });
      if (!(await lstat(folder)).isDirectory()) throw new Error("模型子目录须为普通目录");
    }
    const existing = await fileInfo(target);
    if (existing) {
      progress.state = "verifying";
      if (
        !existing.isFile() ||
        existing.size !== file.bytes ||
        !(await verifyModelFile(target, file.sha256, signal))
      ) {
        throw new Error(`现有 ${file.name} 校验失败。请移走该文件或更换目录后重试。`);
      }
    } else {
      progress.state = "downloading";
      const temporary = join(folder, `.${basename(target)}.${crypto.randomUUID()}.part`);
      try {
        const transferSignal = AbortSignal.any([
          signal,
          AbortSignal.timeout((file.bytes > 4e9 ? 120 : 20) * 60_000),
        ]);
        const url = file.url ?? `${model.source}/resolve/${model.revision}/${file.name}`;
        const response =
          file.url && file.bytes > 4e9
            ? null
            : await fetchArtifact(url, { signal: transferSignal });
        if (response && (!response.ok || !response.body)) {
          void response.body?.cancel().catch(() => {});
          throw new Error(`下载 ${file.name} 失败（HTTP ${response.status}）`);
        }
        let received = 0;
        const hash = createHash("sha256");
        const meter = new Transform({
          transform(chunk: Buffer, _encoding, done) {
            received += chunk.length;
            if (received > file.bytes) return done(new Error(`${file.name} 超过登记大小`));
            hash.update(chunk);
            progress.bytes = verifiedBytes + received;
            done(null, chunk);
          },
        });
        await pipeline(
          response?.body ?? ranges(file, url, transferSignal, fetchArtifact),
          meter,
          createWriteStream(temporary, { flags: "wx" }),
          {
            signal: transferSignal,
          },
        );
        progress.state = "verifying";
        if (received !== file.bytes || hash.digest("hex") !== file.sha256) {
          throw new Error(`${file.name} 的大小或 SHA-256 与发行记录不一致`);
        }
        signal.throwIfAborted();
        await link(temporary, target).catch((error: NodeJS.ErrnoException) => {
          if (error.code === "EPERM" || error.code === "ENOTSUP") {
            throw new Error("当前目录不支持安全落盘所需的硬链接，请选择 NTFS 等支持硬链接的磁盘");
          }
          throw error;
        });
      } finally {
        await rm(temporary, { force: true });
      }
    }
    verifiedBytes += file.bytes;
    progress.bytes = verifiedBytes;
  }
}
