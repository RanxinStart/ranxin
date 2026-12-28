import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import execa from "execa";

export function findScripts(dir = process.cwd()): Record<string, string> {
  for (;;) {
    try {
      const { scripts } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      if (!scripts || typeof scripts !== "object" || Array.isArray(scripts)) return {};
      return Object.fromEntries(
        Object.entries(scripts).filter(
          (pair): pair is [string, string] => typeof pair[1] === "string",
        ),
      );
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("无法读取项目 package.json，请检查权限和 JSON 格式");
      }
    }
    if (dirname(dir) === dir) return {};
    dir = dirname(dir);
  }
}

const aliases = ["start", "dev", "serve"];
export function resolveScript(scripts: Record<string, string>, name: string) {
  if (Object.hasOwn(scripts, name)) return name;
  if (aliases.includes(name)) return aliases.find((key) => Object.hasOwn(scripts, key));
}

export function runScript(name: string, args: string[] = []) {
  const extra = args[0] === "--" ? args.slice(1) : args;
  const result = execa.sync("npm", ["run", name, ...(extra.length ? ["--", ...extra] : [])], {
    stdio: "inherit",
    reject: false,
    preferLocal: false,
  });
  process.exitCode = result.exitCode ?? 1;
  if (result.failed && result.exitCode === undefined) throw new Error("无法执行 npm 脚本");
}
