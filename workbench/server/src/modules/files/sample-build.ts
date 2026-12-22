import { readFileSync } from "node:fs";
import type { WorkbenchConfig } from "../../config.ts";
import { jsonResult } from "../../http/response.ts";
import { hash, loadProject } from "../../lib/manifest.ts";
import type { Route } from "../../router.ts";
import { resolveRegisteredFile } from "./service.ts";

const project = "live-app-sample";
const path = "html/checklist.html";

function sampleBuild(root: string) {
  try {
    const { manifest } = loadProject(root, project);
    const artifact = manifest.artifacts.find((item) => item.path === path);
    if (!artifact?.sha256 || artifact.storage !== "saved") return null;
    const registered = resolveRegisteredFile(root, project, path);
    if (registered.size > 64 * 1024 || registered.size !== artifact.bytes) return null;
    const bytes = readFileSync(registered.file);
    // 登记和文件指纹一致，才把样板作为一次完整构建显示。
    if (hash(bytes) !== artifact.sha256) return null;
    let builtAt: string | undefined;
    for (let i = manifest.events.length - 1; i >= 0; i--) {
      const item = manifest.events[i];
      if (
        item?.action === "artifact-registered" &&
        item.artifactId === artifact.id &&
        item.sha256 === artifact.sha256
      ) {
        builtAt = item.at;
        break;
      }
    }
    if (!builtAt) return null;
    const encoded = /<small>([^<]{1,120})<\/small>/.exec(bytes.toString("utf8"))?.[1];
    const label = encoded
      ?.replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"')
      .replaceAll("&amp;", "&");
    if (!label || label.length > 20 || /[\p{Cc}\p{Cf}]/u.test(label)) return null;
    return { fingerprint: artifact.sha256, version: label, builtAt };
  } catch {
    return null;
  }
}

export function sampleBuildRoute(config: WorkbenchConfig): Route {
  return {
    method: "GET",
    segments: ["api", "previews", project, "build"],
    handler: () => jsonResult({ build: sampleBuild(config.root) }),
  };
}
