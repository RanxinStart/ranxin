import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { readOnlineSkillTags } from "../../../../shared/local-skills.ts";
import { ensurePlainDirectory } from "./sync-storage.ts";

const run = promisify(execFile);
export const skillOrigin = "https://skill.ranxin.cc";
export type OnlineRelease = { name: string; version: string; sha256: string; tags?: string[] };
export type SkillSyncClient = {
  list: () => Promise<OnlineRelease[]>;
  prepare: (release: OnlineRelease) => Promise<string>;
};
export const validSkillName = (name: unknown): name is string =>
  typeof name === "string" &&
  name.length <= 64 &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) &&
  !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(name);
export const validSkillVersion = (version: unknown): version is string =>
  typeof version === "string" &&
  version.length <= 64 &&
  /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/.test(version) &&
  version.split(".").every((part) => Number(part) <= 4294967295);
export const validDigest = (sha: unknown): sha is string =>
  typeof sha === "string" && /^[a-f0-9]{64}$/.test(sha);

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("线上技能返回格式异常");
  return value as Record<string, unknown>;
}

export function parseCatalog(value: unknown): OnlineRelease[] {
  const skills = asRecord(value).skills;
  if (!Array.isArray(skills) || skills.length > 100) throw Error("线上技能清单格式异常");
  const names = new Set<string>();
  return skills.map((raw: unknown) => {
    const { name, version, sha256, active, tags } = asRecord(raw);
    if (
      !validSkillName(name) ||
      !validSkillVersion(version) ||
      !validDigest(sha256) ||
      active !== true ||
      names.has(name)
    )
      throw Error("线上发布版本数据异常");
    names.add(name);
    const onlineTags = readOnlineSkillTags(tags);
    return { name, version, sha256, ...(onlineTags ? { tags: onlineTags } : {}) };
  });
}

async function regular(path: string) {
  const stat = await lstat(path).catch(() => undefined);
  return !!stat?.isFile() && stat.nlink === 1 && (await realpath(path)) === path;
}

function shellPath(path: string) {
  return path.replace(/\\/g, "/");
}

export function createOnlineSkillClient(
  workbenchRoot: string,
  signal: AbortSignal,
): SkillSyncClient {
  async function execute(args: string[]) {
    const home = await realpath(homedir());
    const scripts = join(home, ".codex", "skills", "ranxin-skill", "scripts");
    const script = join(scripts, "agent-call.sh");
    const prepare = join(scripts, "prepare-skill.py");
    const key = join(home, ".ranxin", "identity");
    const principalPath = join(home, ".ranxin", "principal");
    if (!(await regular(script)) || !(await regular(prepare)))
      throw Error("未找到本机 Ranxin 技能库客户端，请先安装或更新 ranxin-skill。");
    if (!(await regular(key)) || !(await regular(principalPath)))
      throw Error("本机尚未完成 Ranxin 签名身份认领，请先通过技能库客户端认领。");
    const info = await lstat(principalPath);
    if (info.size > 512) throw Error("本机签名身份格式异常。");
    const principal = (await readFile(principalPath, "utf8")).trim();
    if (!principal || /\s/.test(principal)) throw Error("本机签名身份尚未认领或格式异常。");
    const bash =
      process.platform === "win32"
        ? join(process.env.ProgramFiles ?? "C:/Program Files", "Git", "bin", "bash.exe")
        : "/usr/bin/bash";
    const actualBash = await realpath(bash).catch(() => undefined);
    if (!actualBash || !(await lstat(actualBash)).isFile())
      throw Error("找不到 Git Bash，请先配置本机客户端。");
    const root = await realpath(workbenchRoot);
    const local = await ensurePlainDirectory(root, ".local");
    const cache = await ensurePlainDirectory(local, "skill-sync-cache");
    try {
      const result = await run(actualBash, [shellPath(script), ...args], {
        cwd: scripts,
        windowsHide: true,
        timeout: 120_000,
        maxBuffer: 1024 * 1024,
        signal,
        env: {
          ...process.env,
          RANXIN_SKILL_URL: skillOrigin,
          RANXIN_SKILL_NAMESPACE: "ranxin-skill",
          RANXIN_CONTROL_URL: "https://control.ranxin.cc",
          RANXIN_SKILL_KEY: shellPath(key),
          RANXIN_SKILL_PRINCIPAL: principal,
          RANXIN_SKILL_CACHE: cache,
        },
      });
      return { value: JSON.parse(result.stdout) as unknown, cache };
    } catch {
      throw Error("线上技能库请求失败，请检查网络、本机签名身份或客户端配置。");
    }
  }

  return {
    async list() {
      return parseCatalog((await execute(["search_skills", "{}"])).value);
    },
    async prepare(release) {
      const { value, cache } = await execute(["--prepare", release.name, release.version]);
      const output = asRecord(value);
      const originHash = createHash("sha256").update(skillOrigin).digest("hex");
      const expected = join(
        cache,
        originHash,
        `skill-${release.name}`,
        release.version,
        release.sha256,
      );
      if (
        output.name !== release.name ||
        output.version !== release.version ||
        output.sha256 !== release.sha256 ||
        typeof output.directory !== "string" ||
        resolve(output.directory) !== expected ||
        (await realpath(expected)) !== expected
      )
        throw Error("准备的技能版本、摘要或缓存目录与线上清单不一致。");
      return expected;
    },
  };
}
