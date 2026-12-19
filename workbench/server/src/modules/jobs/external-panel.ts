import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import type { ExternalServicePanel } from "../../../../shared/external-service-panel.ts";
import { localUrl } from "./health.ts";

const entryId = /^[a-z][a-z0-9-]{0,31}$/;
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("invalid object");
  return value as Record<string, unknown>;
}
function fields(value: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) throw Error("invalid field");
}
function label(value: unknown, maximum: number) {
  if (typeof value !== "string" || !value.trim() || value.length > maximum)
    throw Error("invalid label");
  return value.trim();
}

export function parseExternalPanel(
  input: unknown,
  allowedPorts: readonly number[],
  approvedChecks: readonly string[] = [],
): ExternalServicePanel {
  const body = object(input);
  fields(body, ["version", "entries", "entriesTitle", "serviceTitle", "serviceChecks", "batch"]);
  if (body.version !== 1 || !Array.isArray(body.entries) || body.entries.length > 8)
    throw Error("invalid panel version or entries");
  const ids = new Set<string>();
  const entries = body.entries.map((item: unknown) => {
    const entry = object(item);
    fields(entry, ["id", "label", "url"]);
    const id = label(entry.id, 32);
    const url = localUrl(entry.url);
    if (!entryId.test(id) || ids.has(id) || !allowedPorts.includes(Number(url.port)))
      throw Error("invalid entry");
    ids.add(id);
    return { id, label: label(entry.label, 48), url: url.href };
  });
  let serviceChecks: ExternalServicePanel["serviceChecks"];
  if (body.serviceChecks !== undefined) {
    if (
      !approvedChecks.length ||
      !Array.isArray(body.serviceChecks) ||
      body.serviceChecks.length !== approvedChecks.length
    )
      throw Error("invalid service checks");
    const seen = new Set<string>();
    serviceChecks = body.serviceChecks.map((value: unknown) => {
      const item = object(value);
      fields(item, ["id", "label"]);
      const id = label(item.id, 32);
      if (!approvedChecks.includes(id) || seen.has(id)) throw Error("invalid service check");
      seen.add(id);
      return { id, label: label(item.label, 48) };
    });
  }
  let batch: ExternalServicePanel["batch"];
  if (body.batch !== undefined) {
    const option = object(body.batch);
    fields(option, ["title", "option", "description", "monitorEntry"]);
    const monitorEntry =
      option.monitorEntry === undefined ? undefined : label(option.monitorEntry, 32);
    if (monitorEntry && !ids.has(monitorEntry)) throw Error("invalid monitor entry");
    batch = {
      title: label(option.title, 48),
      option: option.option === undefined ? undefined : label(option.option, 80),
      description: label(option.description, 180),
      monitorEntry,
    };
  }
  return {
    version: 1,
    entries,
    entriesTitle: body.entriesTitle === undefined ? undefined : label(body.entriesTitle, 48),
    serviceTitle: label(body.serviceTitle, 48),
    serviceChecks,
    batch,
  };
}

export function readExternalPanel(
  project: string,
  allowedPorts: readonly number[],
  approvedChecks: readonly string[] = [],
) {
  const file = join(project, "workbench-service.json");
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return undefined;
  if (!stat.isFile() || stat.size > 16384 || realpathSync.native(file) !== file)
    throw Error("unsafe panel definition");
  return parseExternalPanel(
    JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")),
    allowedPorts,
    approvedChecks,
  );
}
