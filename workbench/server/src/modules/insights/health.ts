import { posix } from "node:path";
import { legacyPath } from "../../../../../scripts/layout.mjs";
import type { Source } from "./files.ts";
import { type Graph, object, runtime } from "./graph.ts";

function dependencies(file: Source) {
  return file.remember("packages", () => {
    const cargo = file.path.endsWith("Cargo.toml");
    const data = object(cargo ? runtime.TOML.parse(file.text) : JSON.parse(file.text));
    const entries = [
      "dependencies",
      "devDependencies",
      "dev-dependencies",
      "build-dependencies",
      "peerDependencies",
      "optionalDependencies",
    ].flatMap((k) => Object.entries(object(data[k])));
    return entries
      .map(([name, value]) => {
        const version = typeof value === "string" ? value : object(value).version;
        return {
          name,
          version:
            typeof version === "string" && /^[\w.~^+*><=| -]{1,80}$/.test(version)
              ? version
              : "本地或外部引用",
          path: file.path,
        };
      })
      .filter((d) => /^[@\w./-]{1,100}$/.test(d.name));
  });
}

export function health(graph: Graph) {
  const list = graph.files.get("docs/standards/dependency-allowlist.md");
  const chunks = list?.text.split(/^## Rust/m);
  if (chunks?.[1] && chunks[0]) {
    const [rust, desktop] = chunks[1].split(/^## V4/m);
    if (desktop) {
      const rows = desktop.split("\n").filter((row) => row.startsWith("| `"));
      chunks[0] += `\n${rows.filter((row) => !row.startsWith("| `tauri`")).join("\n")}`;
      chunks[1] = `${rust}\n${rows.filter((row) => row.startsWith("| `tauri`")).join("\n")}`;
    }
  }
  const whitelist = chunks?.map(
    (chunk) =>
      new Set(
        [...chunk.matchAll(/^\|\s*([^|]+)\|/gm)].flatMap((m) =>
          [...(m[1] ?? "").matchAll(/\x60([^\x60]+)\x60/g)].map((p) => p[1]),
        ),
      ),
  );
  const registry = graph.files.get("AGENTS.md");
  for (const project of graph.projects.values()) {
    const dir = project.dir;
    const first = graph.files.get(project.files[0] ?? "");
    if (!first) continue;
    const legacy = legacyPath(dir);
    const known = legacy.startsWith("ranxin-");
    const local = graph.files.get(`${dir}/AGENTS.md`);
    if (!local && !["nginx-gateway", ".", "scripts", "docs"].includes(legacy)) {
      graph.issue(
        dir,
        first.at(),
        "root-agents",
        "缺少局部规则",
        dir,
        "核对是否可继承上级规则，独立子系统补充 AGENTS.md",
        known ? "warning" : "info",
        "declared",
      );
    }
    if (known && registry && !registry.text.includes(`${dir}/AGENTS.md`)) {
      graph.issue(
        dir,
        registry.at(),
        "root-agents",
        "根导航未覆盖子系统",
        dir,
        "补齐入口链接，与本地路径保持一致",
      );
    }
    if (
      known &&
      !graph.files.has(`${dir}/docker-compose.yaml`) &&
      !graph.files.has(`${dir}/docker-compose.yml`)
    ) {
      graph.issue(
        dir,
        first.at(),
        "docker-standard",
        "缺少 Compose 清单",
        dir,
        "确认项目类型与部署入口",
      );
    }
    for (const path of project.files) {
      const file = graph.files.get(path);
      if (!file) continue;
      if (/(?:^|\/)(?:Cargo\.toml|package\.json)$/.test(path)) {
        try {
          const deps = dependencies(file);
          project.dependencies.push(...deps);
          const approved = whitelist?.[path.endsWith("Cargo.toml") ? 1 : 0];
          const missing = approved && deps.filter((d) => !approved.has(d.name)).map((d) => d.name);
          if (missing?.length) {
            graph.issue(
              dir,
              file.at(),
              "dependency-allowlist",
              "白名单外依赖待核对",
              [...new Set(missing)].join("、"),
              "历史依赖允许在原范围维护，新增时核对登记与锁文件",
              "info",
              "unknown",
            );
          }
        } catch {
          graph.issue(
            dir,
            file.at(),
            "dependency-allowlist",
            "依赖清单解析失败",
            path,
            "检查清单语法",
            "warning",
            "unknown",
          );
        }
      }
      if (
        known &&
        /\/server\/src\/modules\/[^/]+\/mod\.rs$/.test(path) &&
        !path.includes("/auth/") &&
        /pub mod handler;/.test(file.text)
      ) {
        const missing = ["handler", "service", "model"].filter(
          (name) =>
            !graph.files.has(`${posix.dirname(path)}/${name}.rs`) &&
            !graph.files.has(`${posix.dirname(path)}/${name}/mod.rs`),
        );
        if (missing.length)
          graph.issue(
            dir,
            file.at(),
            "project-structure",
            "模块分层待核对",
            `${posix.basename(posix.dirname(path))} · 未找到 ${missing.join("、")}`,
            "核对模块是否采用共享模型或已有结构",
            "info",
          );
      }
      if (known && path.endsWith("/Dockerfile")) {
        const m = file.text.match(/^EXPOSE\s+(\d+)/im);
        if (m && m[1] !== "80" && m[1] !== "5432")
          graph.issue(
            dir,
            file.at(m.index),
            "docker-standard",
            "暴露端口待核对",
            `EXPOSE ${m[1]}`,
            "HTTP 服务使用内部 80，状态服务按原生端口核对",
          );
      }
      if (path.endsWith("/auth-policy.toml")) {
        try {
          const policy = object(runtime.TOML.parse(file.text));
          const exempt = Array.isArray(policy.exempt_paths)
            ? policy.exempt_paths.filter((p): p is string => typeof p === "string")
            : [];
          const secured = Array.isArray(policy.secured_paths)
            ? policy.secured_paths.filter((p): p is string => typeof p === "string")
            : [];
          if (typeof policy.app_name === "string" && policy.app_name !== legacy.slice(7))
            graph.issue(
              dir,
              file.find("app_name"),
              "auth",
              "认证应用名与工程名不一致",
              "策略名称可能来自别名",
              "核对 Control 项目登记与 public_apps 约定",
            );
          if (exempt.some((p) => ["*", "/", "/api/", "/api/*"].includes(p)))
            graph.issue(
              dir,
              file.find("exempt_paths"),
              "auth",
              "认证豁免覆盖整个 API",
              "豁免规则优先于强制保护规则",
              "限制为健康检查和必要的公开入口",
              "error",
              "declared",
            );
          else if (
            exempt.some((p) =>
              secured.some(
                (s) =>
                  p === s ||
                  ((p.endsWith("/") || p.endsWith("*")) && s.startsWith(p.replace(/\*$/, ""))),
              ),
            )
          )
            graph.issue(
              dir,
              file.find("exempt_paths"),
              "auth",
              "认证豁免覆盖受保护路径",
              "存在被豁免规则完整覆盖的 secured_paths 条目",
              "缩小豁免范围并核对匹配顺序",
            );
          if (Array.isArray(policy.public_paths) && policy.public_paths.includes("*"))
            graph.issue(
              dir,
              file.at(),
              "auth",
              "公开路径包含通配符",
              "检查公开路径生效范围",
              "核对默认保护及 secured_paths 优先级",
            );
        } catch {
          graph.issue(
            dir,
            file.at(),
            "auth",
            "认证策略解析失败",
            path,
            "核对 TOML 语法",
            "warning",
            "unknown",
          );
        }
      }
    }
  }
}
