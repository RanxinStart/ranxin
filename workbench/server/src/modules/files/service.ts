import { spawn } from "node:child_process";
import { existsSync, lstatSync } from "node:fs";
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

export type RevealFile = (file: string) => Promise<void>;

export const revealInExplorer: RevealFile = async (file) => {
  if (process.platform !== "win32") throw new AppError(501, "当前系统暂不支持打开文件位置");
  await new Promise<void>((resolve, reject) => {
    const child = spawn("explorer.exe", ["/select,", file], {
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
