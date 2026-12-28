import { spawn } from "node:child_process";
import { existsSync, lstatSync } from "node:fs";
import { dirname, isAbsolute, relative, sep } from "node:path";
import { AppError } from "../../error.ts";
import { loadProject } from "../../lib/manifest.ts";
import { contentTypeOf, isHtml, isMp4, isPreviewImage, isSvg } from "../../lib/mime.ts";
import { artifactPath, toSlash } from "../../lib/paths.ts";

export interface RegisteredFile {
  file: string;
  contentType: string;
  size: number;
  headers: Record<string, string>;
}

const HTML_CSP = "sandbox allow-scripts allow-forms allow-popups allow-modals allow-downloads";
const SVG_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

export type RevealFile = (file: string, directory?: boolean) => Promise<void>;

export const revealInExplorer: RevealFile = async (file, directory = false) => {
  if (process.platform !== "win32") throw new AppError(501, "当前系统暂不支持打开文件位置");
  await new Promise<void>((resolve, reject) => {
    const child = spawn("explorer.exe", directory ? [file] : ["/select,", file], {
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    child.once("error", () => reject(new AppError(500, "无法启动文件资源管理器")));
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
};

export async function revealArtifact(
  root: string,
  projectId: string,
  artifactId: string,
  reveal: RevealFile,
): Promise<void> {
  const { manifest } = loadProject(root, projectId);
  const artifact = manifest.artifacts.find((entry) => entry.id === artifactId);
  if (!artifact || artifact.storage !== "saved") throw new AppError(404, "文件未登记或尚未落盘");
  const { file } = resolveRegisteredFile(root, projectId, artifact.path);
  await reveal(file);
}

// 语义集合可能跨目录：从已登记的实际文件计算最近的共同目录，不接受客户端路径。
export async function revealProjectDirectory(
  root: string,
  projectId: string,
  artifactIds: string[],
  reveal: RevealFile,
): Promise<void> {
  const { dir, manifest } = loadProject(root, projectId);
  const byId = new Map(manifest.artifacts.map((entry) => [entry.id, entry]));
  let common: string | undefined;
  for (const id of new Set(artifactIds)) {
    const artifact = byId.get(id);
    if (!artifact || artifact.storage !== "saved") throw new AppError(404, "文件未登记或尚未落盘");
    const file = artifactPath(dir, artifact.path);
    if (!existsSync(file) || !lstatSync(file).isFile())
      throw new AppError(404, "文件不存在，请刷新资源");
    const parent = dirname(file);
    if (!common) common = parent;
    else {
      while (common !== dir) {
        const rel = relative(common, parent);
        if (rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel)) break;
        common = dirname(common);
      }
    }
  }
  await reveal(common ?? dir, true);
}

export function resolveRegisteredFile(
  root: string,
  projectId: string,
  relativePath: string,
): RegisteredFile {
  const { dir, manifest } = loadProject(root, projectId);
  const normalized = toSlash(relativePath);
  const artifact = manifest.artifacts.find((entry) => entry.path === normalized);
  if (!artifact || artifact.storage !== "saved") {
    throw new AppError(404, "文件未登记或尚未落盘");
  }
  const file = artifactPath(dir, normalized);
  if (!existsSync(file)) {
    throw new AppError(404, "文件不存在");
  }
  const stat = lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) {
    throw new AppError(404, "文件不存在");
  }
  const headers: Record<string, string> = { "content-disposition": "inline" };
  if (isHtml(normalized)) {
    headers["content-security-policy"] = HTML_CSP;
  } else if (isSvg(normalized)) {
    headers["content-security-policy"] = SVG_CSP;
  } else if (
    !isPreviewImage(normalized) &&
    !isMp4(normalized) &&
    !/\.(?:css|m?js)$/i.test(normalized)
  ) {
    headers["content-disposition"] = "attachment";
  }
  return { file, contentType: contentTypeOf(normalized), headers, size: stat.size };
}
