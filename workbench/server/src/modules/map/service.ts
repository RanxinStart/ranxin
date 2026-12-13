import { execFile } from "node:child_process";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { canonicalPath } from "../../../../../scripts/layout.mjs";
import { inventory } from "../../../../../scripts/projects.js";

const run = promisify(execFile);
const regular = (file: string) => lstatSync(file, { throwIfNoEntry: false })?.isFile();
const folder = (file: string) => lstatSync(file, { throwIfNoEntry: false })?.isDirectory();

export function gatewayRoute(text: string) {
  const conf = text.replace(/#.*/g, "");
  const entry = conf.match(/set\s+\$upstream_entry\s+http:\/\/([\w.-]+-entry)(?::80)?\s*;/)?.[1];
  const domains = conf
    .match(/\bserver_name\s+([\w.\s-]+);/)?.[1]
    ?.trim()
    .split(/\s+/);
  if (!entry || !domains || !/proxy_pass\s+\$upstream_entry\s*;/.test(conf)) return;
  return { entry, domains };
}

export async function projectMap(root: string) {
  const options = { cwd: root, timeout: 10000, maxBuffer: 32 * 1024 * 1024, windowsHide: true };
  const { stdout } = await run(
    "git",
    [
      "--no-optional-locks",
      "status",
      "--branch",
      "--porcelain=v1",
      "-z",
      "--no-renames",
      "--untracked-files=all",
    ],
    options,
  );
  const split = stdout.indexOf("\0");
  const branch = stdout.slice(3, split).split("...")[0];
  const catalog = JSON.parse(readFileSync(join(root, "projects.json"), "utf8"));
  const { rows, errors } = inventory(root, catalog, stdout.slice(split + 1), true);
  const nested = canonicalPath("nginx-gateway");
  const gatewayDir = rows.some((row) => row.dir === nested) ? nested : "nginx-gateway";
  const gateway = join(root, gatewayDir);
  const base = join(gateway, "conf.d");
  const routes: { entry: string; domains: string[]; source: string }[] = [];
  if ((gatewayDir !== nested || folder(join(root, "infra"))) && folder(gateway) && folder(base)) {
    for (const file of readdirSync(base)) {
      const path = join(base, file);
      if (!file.endsWith(".conf") || !regular(path)) continue;
      const route = gatewayRoute(readFileSync(path, "utf8"));
      if (route) routes.push({ ...route, source: `${gatewayDir}/conf.d/${file}` });
    }
  }
  const nodes = rows.map((row) => {
    const dir = join(root, row.dir);
    const compose = join(dir, "docker-compose.yaml");
    const containers =
      row.dir !== "." && folder(dir) && regular(compose)
        ? Array.from(
            readFileSync(compose, "utf8").matchAll(
              /^\s*container_name:\s*["']?([\w.-]+)["']?\s*(?:#.*)?$/gm,
            ),
            (m) => m[1] as string,
          )
        : [];
    return { ...row, containers, routes: routes.filter((r) => containers.includes(r.entry)) };
  });
  for (const route of routes) {
    if (!nodes.some((n) => n.containers.includes(route.entry)))
      errors.push(`未匹配入口 ${route.entry}`);
  }
  return { branch, nodes, errors };
}
