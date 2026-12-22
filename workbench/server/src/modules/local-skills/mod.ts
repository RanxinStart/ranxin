import { lstat, open, readdir, realpath } from "node:fs/promises";
import { resolve } from "node:path";
import type { LocalSkill } from "../../../../shared/local-skills.ts";
import { jsonResult } from "../../http/response.ts";
import type { Route } from "../../router.ts";
import { readSyncManifest } from "./sync-storage.ts";

const metadataLimit = 16 * 1024;
const yaml = (
  globalThis as typeof globalThis & { Bun?: { YAML?: { parse(value: string): unknown } } }
).Bun?.YAML;

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function extractMetadata(
  content: string,
  folder: string,
): Pick<LocalSkill, "name" | "description"> {
  const fallback = { name: folder, description: null };
  const frontmatter = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(
    content,
  )?.[1];
  if (!frontmatter || !yaml) return fallback;
  try {
    const fields = record(yaml.parse(frontmatter));
    const metadata = record(fields?.metadata);
    const name = [metadata?.["display_name"], metadata?.["displayName"], fields?.name].find(
      (value): value is string =>
        typeof value === "string" && !!value.trim() && value.trim().length <= 160,
    );
    const description = typeof fields?.description === "string" ? fields.description.trim() : "";
    return { name: name?.trim() ?? folder, description: description || null };
  } catch {
    return fallback;
  }
}

async function statIfPresent(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function readSkill(root: string, folder: string): Promise<LocalSkill | undefined> {
  const directory = resolve(root, folder);
  const file = resolve(directory, "SKILL.md");
  const stat = await statIfPresent(file);
  if (
    !stat?.isFile() ||
    stat.nlink !== 1 ||
    (await realpath(directory)) !== directory ||
    (await realpath(file)) !== file
  )
    return;
  // 只读取有界的 YAML 头，绝不返回 SKILL.md 正文或执行其内容。
  const handle = await open(file, "r");
  try {
    const opened = await handle.stat();
    if (
      !opened.isFile() ||
      opened.nlink !== 1 ||
      opened.ino !== stat.ino ||
      opened.dev !== stat.dev
    )
      return;
    const buffer = Buffer.alloc(metadataLimit);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    const provenance = await readSyncManifest(directory, folder);
    return {
      directory,
      folder,
      ...(provenance ? { onlineVersion: provenance.version } : {}),
      ...(provenance?.tags?.length ? { onlineTags: provenance.tags } : {}),
      ...extractMetadata(buffer.subarray(0, bytesRead).toString("utf8"), folder),
    };
  } finally {
    await handle.close();
  }
}

export function localSkillRoutes(workbenchRoot: string): Route[] {
  const root = resolve(workbenchRoot, "library", "ranxin-skill");
  return [
    {
      method: "GET",
      segments: ["api", "local-skills"],
      handler: async () => {
        if (!(await statIfPresent(root))?.isDirectory()) return jsonResult([]);
        // 允许工作台根本身是可信的本机路径，但库目录不得重定向到其他位置。
        const expected = resolve(await realpath(workbenchRoot), "library", "ranxin-skill");
        if ((await realpath(root)) !== expected) return jsonResult([]);
        const entries = await readdir(root, { withFileTypes: true });
        const skills: LocalSkill[] = [];
        for (const entry of entries) {
          if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
          const skill = await readSkill(expected, entry.name).catch(() => undefined);
          if (skill) skills.push(skill);
        }
        return jsonResult(
          skills.sort((a, b) => a.name.localeCompare(b.name) || a.folder.localeCompare(b.folder)),
        );
      },
    },
  ];
}
