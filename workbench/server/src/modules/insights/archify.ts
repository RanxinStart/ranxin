import { posix } from "node:path";
import { legacyPath } from "../../../../../scripts/layout.mjs";
import { readBounded } from "./files.ts";
import { type Graph, object } from "./graph.ts";

// Only consume schema v1, never run an imported command,
// return arbitrary report text, or follow a diagnostic path outside the source catalogue.
export function importReport(graph: Graph, scope: string, report: unknown, historical = false) {
  const data = object(report);
  if (data.schema_version !== 1 || !Array.isArray(data.diagnostics)) return false;
  let ignored = 0;
  const meta = object(data.ranxin);
  if (!historical && Array.isArray(data.edges)) {
    for (const raw of data.edges.slice(0, 5000)) {
      const evidence = object(raw).evidence;
      if (!Array.isArray(evidence)) continue;
      for (const item of evidence.slice(0, 80)) {
        const link = object(item);
        if (typeof link.file !== "string" || typeof link.to !== "string") continue;
        const from = graph.files.get(scope + "/" + link.file);
        const to = graph.files.get(scope + "/" + link.to);
        const line = Number(link.line);
        if (!from || !to || !Number.isSafeInteger(line) || line < 1 || line > from.lines.length)
          continue;
        graph.edge(
          from.path,
          to.path,
          "import",
          link.typeOnly ? "Archify · 类型引用" : "Archify · 模块引用",
          { path: from.path, line },
          "inferred",
        );
      }
    }
  }
  for (const item of data.diagnostics.slice(0, 500)) {
    const d = object(item);
    const evidence = object(d.evidence);
    const hit = object(Array.isArray(evidence.imports) ? evidence.imports[0] : undefined);
    const subject = object(d.subject);
    const candidates = object(d.evidenceDigest).files;
    const candidate =
      hit.file ??
      subject.file ??
      (Array.isArray(candidates)
        ? candidates.find(
            (path: unknown) => typeof path === "string" && graph.files.has(scope + "/" + path),
          )
        : undefined);
    const module =
      typeof subject.module === "string" && /^[\w-]{1,90}$/.test(subject.module)
        ? subject.module
        : "";
    const relative =
      candidate ??
      (module
        ? graph.files.has(scope + "/Cargo.toml")
          ? "Cargo.toml"
          : "package.json"
        : undefined);
    if (
      typeof relative !== "string" ||
      relative.split("/").includes("..") ||
      !/^[\w./@-]+$/.test(relative)
    ) {
      ignored++;
      continue;
    }
    const file = graph.files.get(`${scope}/${relative}`);
    if (!file || typeof d.code !== "string" || !/^[a-z][a-z0-9/-]{1,80}$/i.test(d.code)) {
      ignored++;
      continue;
    }
    const line = Number(hit.line ?? subject.line ?? 1);
    const metrics =
      typeof evidence.complexity === "number" ? " · 圈复杂度 " + evidence.complexity : "";
    const fn =
      typeof subject.function === "string" && /^[\w$.:/-]{1,100}$/.test(subject.function)
        ? " · " + subject.function
        : "";
    const at =
      typeof meta.at === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(meta.at)
        ? " · " + meta.at.slice(0, 16) + " UTC"
        : "";
    const severity =
      d.severity === "error" ? "error" : d.severity === "warning" ? "warning" : "info";
    const reported = { error: "原报错", warning: "原警告", info: "原提示" }[severity];
    graph.issue(
      file.project,
      {
        path: file.path,
        line: Number.isSafeInteger(line) && line > 0 && line <= file.lines.length ? line : 1,
      },
      "project-structure",
      historical ? `Archify 历史快照 · ${d.code}` : `Archify · ${d.code}`,
      (candidate ? relative : "模块 " + module + " · 无单行依据，链接指向工程清单") +
        fn +
        metrics +
        at +
        (historical ? " · " + reported : ""),
      historical
        ? "先在工程任务里重新分析；旧报告行号不保证对应现在的源码。"
        : metrics
          ? "先核对分支覆盖测试，再按职责拆分条件。以报告生成时的代码为准。"
          : "核对模块引用方向与边界，确认报告与当前代码版本一致。",
      historical ? "info" : severity,
      historical ? "unknown" : "inferred",
    );
  }
  if (ignored || data.diagnostics.length > 500)
    graph.limits.push(
      `${scope} · ${ignored + Math.max(0, data.diagnostics.length - 500)} 条外部诊断未纳入`,
    );
  return true;
}
export async function archify(root: string, graph: Graph) {
  let imported = 0;
  const scopes = new Set(
    [...graph.files.keys()]
      .filter((f) => /\/(?:package\.json|Cargo\.toml)$/.test(f))
      .map((f) => posix.dirname(f)),
  );
  scopes.delete("workbench"); // web and server have separate reports.
  const latest = new Map<string, number>();
  for (const f of graph.files.values()) {
    if (!/\.(?:[cm]?[jt]sx?|vue|rs)$|\/(?:package\.json|Cargo\.toml)$/.test(f.path)) continue;
    let key = posix.dirname(f.path);
    while (key !== "." && !scopes.has(key)) key = posix.dirname(key);
    if (scopes.has(key)) latest.set(key, Math.max(latest.get(key) ?? 0, f.modifiedAt));
  }
  const outdated: string[] = [];
  for (const scope of scopes) {
    const legacy = legacyPath(scope);
    let report = await readBounded(
      root,
      `workbench/.local/archify/${scope}/findings.json`,
      4 * 1024 * 1024,
    );
    let legacyReport = false;
    if (!report && legacy !== scope) {
      report = await readBounded(
        root,
        `workbench/.local/archify/${legacy}/findings.json`,
        4 * 1024 * 1024,
      );
      legacyReport = !!report;
      if (legacyReport) graph.limits.push(`${scope} · 暂用迁移前的 Archify 快照，建议重新分析。`);
    }
    if (!report) continue;
    try {
      const data = JSON.parse(report.text);
      const at = Date.parse(String(object(data.ranxin).at));
      const historical = legacyReport || !Number.isFinite(at) || (latest.get(scope) ?? 0) > at;
      if (importReport(graph, scope, data, historical)) {
        if (historical) outdated.push(scope);
        imported++;
        continue;
      }
    } catch {
      /* handled as unsupported below */
    }
    graph.limits.push(`${scope} · 无法解析外部报告`);
  }
  graph.limits.push(
    `Archify 已载入 ${imported}/${scopes.size} 个源码清单目录的报告。此比例不代表文件或测试覆盖率。`,
  );
  if (outdated.length)
    graph.limits.push(
      `报告时间未知或有更新文件 · ${outdated.join("、")}。旧报告只保留为历史提示，不参与当前告警和依赖图；文件时间无法检出所有删除。`,
    );
  return imported;
}
