import { readdirSync, type Dirent } from "node:fs";
import { join } from "node:path";

const ignored = new Set([".git", "node_modules", "dist", "build", "target", ".next", "coverage"]);

export function findPackages(
  root: string,
  read = (dir: string): Dirent[] => readdirSync(dir, { withFileTypes: true }),
) {
  const found: string[] = [];
  const pending = [root];
  while (pending.length) {
    const dir = pending.pop()!;
    let entries: Dirent[];
    try {
      entries = read(dir);
    } catch (e) {
      if (
        ["EACCES", "EPERM", "ENOENT", "ENOTDIR"].includes((e as NodeJS.ErrnoException).code ?? "")
      )
        continue;
      throw e;
    }
    for (const item of entries) {
      if (item.isSymbolicLink()) continue;
      if (item.name === "package.json" && item.isFile()) found.push(dir);
      if (item.isDirectory() && !ignored.has(item.name)) pending.push(join(dir, item.name));
    }
  }
  return found.sort();
}

export function cdCommand(dir: string) {
  // Literal single quotes work in both PowerShell and POSIX shells with different escapes.
  const escape = process.platform === "win32" ? "''" : "'\\''";
  return "cd '" + dir.replaceAll("'", escape) + "'";
}
