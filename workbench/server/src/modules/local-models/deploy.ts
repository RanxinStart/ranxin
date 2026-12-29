import { lstat, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import { LOCAL_MODELS } from "../../../../shared/local-models.ts";
import { loadConfig } from "../../config.ts";

type Profile = { executable: string; args: string[] };

function profilePath(repository: string, id: string) {
  return join(repository, ".local", "local-model-runtimes", `${id}.json`);
}

async function validate(executable: unknown, args: unknown): Promise<Profile> {
  if (
    typeof executable !== "string" ||
    !isAbsolute(executable) ||
    executable.startsWith("\\\\") ||
    executable.startsWith("//") ||
    (process.platform === "win32" && !/\.exe$/i.test(executable)) ||
    !Array.isArray(args) ||
    args.length > 32 ||
    !args.every(
      (value) => typeof value === "string" && value.length <= 2048 && !value.includes("\0"),
    )
  ) {
    throw new Error("适配器需要本机可执行文件的绝对路径和有效参数");
  }
  const info = await lstat(executable).catch(() => null);
  if (!info?.isFile()) throw new Error("找不到已登记的适配器可执行文件");
  return { executable, args };
}

export async function loadRuntimeProfile(repository: string, id: string) {
  const content = await readFile(profilePath(repository, id), "utf8");
  if (content.length > 72_000) throw new Error("适配器配置超过大小限制");
  const profile = JSON.parse(content);
  return validate(profile?.executable, profile?.args);
}

if (import.meta.main) {
  const [id, executable, ...args] = process.argv.slice(2);
  if (!id || !LOCAL_MODELS.some((entry) => entry.id === id && entry.runtime === "external")) {
    throw new Error("请登记使用 external 运行方式的模型，再执行部署命令");
  }
  const profile = await validate(executable, args);
  const path = profilePath(loadConfig().repositoryRoot, id);
  const temporary = `${path}.${crypto.randomUUID()}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  try {
    await writeFile(temporary, `${JSON.stringify(profile, null, 2)}\n`, { flag: "wx" });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
  console.log(`已部署 ${id}，可从工作台启动。`);
}
