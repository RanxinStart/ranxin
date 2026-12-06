import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppError } from "../error.ts";
import type { Artifact } from "./manifest.ts";

export const BASE_VERSION = "base";
export const BASE_LABEL = "未分版";
export const DISCARDED_VERSION = "v0.0";

interface VersionNumber {
  major: number;
  minor: number;
}

const MARKER = /(?<![A-Za-z0-9])v(\d+)(?:\.(\d+))?|V(\d+)(?:\.(\d+))?/g;

function normalize(major: number, minor: number): string {
  return minor === 0 ? `v${major}` : `v${major}.${minor}`;
}

function markersOf(segment: string): string[] {
  const found: string[] = [];
  for (const match of segment.matchAll(MARKER)) {
    const major = Number(match[1] ?? match[3]);
    const minor = Number(match[2] ?? match[4] ?? 0);
    if (Number.isInteger(major) && Number.isInteger(minor)) {
      found.push(normalize(major, minor));
    }
  }
  return found;
}

export interface VersionInfo {
  key: string;
  conflict: boolean;
}

export function versionKeyOfPath(relativePath: string): VersionInfo {
  const segments = relativePath.replace(/\\/g, "/").split("/").filter(Boolean);
  const file = segments.pop() ?? "";
  const directoryMarkers: string[] = [];
  let directoryKey: string | null = null;
  for (const segment of segments) {
    const markers = markersOf(segment);
    if (markers.length > 0) {
      directoryMarkers.push(...markers);
      directoryKey = markers[0] ?? null;
      break;
    }
  }
  const fileMarkers = markersOf(file);

  if (directoryKey) {
    const conflict =
      new Set(directoryMarkers).size > 1 || fileMarkers.some((marker) => marker !== directoryKey);
    return { key: directoryKey, conflict };
  }
  if (fileMarkers.length > 0) {
    return {
      key: fileMarkers[fileMarkers.length - 1] ?? BASE_VERSION,
      conflict: new Set(fileMarkers).size > 1,
    };
  }
  return { key: BASE_VERSION, conflict: false };
}

export function parseVersion(key: string): VersionNumber | null {
  const match = /^v(\d+)(?:\.(\d+))?$/.exec(key);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2] ?? 0) };
}

export function compareVersionKeys(a: string, b: string): number {
  if (a === b) return 0;
  if (a === DISCARDED_VERSION) return -1;
  if (b === DISCARDED_VERSION) return 1;
  if (a === "final") return 1;
  if (b === "final") return -1;
  if (a === BASE_VERSION) return 1;
  if (b === BASE_VERSION) return -1;
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return a.localeCompare(b);
  return left.major - right.major || left.minor - right.minor;
}

export interface VersionGroup {
  key: string;
  label: string;
  artifacts: Artifact[];
  artifactIds: string[];
  updatedAt: string;
  conflict: boolean;
}

export function versionLabel(key: string): string {
  if (key === DISCARDED_VERSION) return "v0.0 · 废稿";
  return key === BASE_VERSION ? BASE_LABEL : key;
}

export interface VersionGroups {
  defaultVersion: string;
  labels: Record<string, string>;
  assignments: Record<string, string>;
}

export function readVersionGroups(dir: string): VersionGroups | undefined {
  const file = join(dir, "version-groups.json");
  if (!existsSync(file)) return undefined;
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    const config = value as Record<string, unknown>;
    const records = (input: unknown): input is Record<string, string> =>
      !!input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.values(input).every((item) => typeof item === "string" && item.length > 0);
    if (
      typeof config.defaultVersion !== "string" ||
      !records(config.labels) ||
      !records(config.assignments)
    )
      throw new Error();
    const labels = config.labels;
    const keys = [config.defaultVersion, ...Object.values(config.assignments)];
    if (keys.some((key) => key === DISCARDED_VERSION || !Object.hasOwn(labels, key)))
      throw new Error();
    return {
      defaultVersion: config.defaultVersion,
      labels: config.labels,
      assignments: config.assignments,
    };
  } catch {
    throw new AppError(500, "项目版本分组配置无效");
  }
}

export function artifactVersion(artifact: Artifact, groups?: VersionGroups): VersionInfo {
  if (artifact.status === "discarded") return { key: DISCARDED_VERSION, conflict: false };
  return groups
    ? { key: groups.assignments[artifact.id] ?? groups.defaultVersion, conflict: false }
    : versionKeyOfPath(artifact.path);
}

export function groupByVersion(artifacts: Artifact[], config?: VersionGroups): VersionGroup[] {
  const groups = new Map<string, VersionGroup>();
  for (const artifact of artifacts) {
    const { key, conflict } = artifactVersion(artifact, config);
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        label:
          key === DISCARDED_VERSION
            ? versionLabel(key)
            : (config?.labels[key] ?? versionLabel(key)),
        artifacts: [],
        artifactIds: [],
        updatedAt: artifact.updatedAt,
        conflict: false,
      };
      groups.set(key, group);
    }
    group.artifacts.push(artifact);
    group.artifactIds.push(artifact.id);
    group.conflict ||= conflict;
    if (artifact.updatedAt > group.updatedAt) {
      group.updatedAt = artifact.updatedAt;
    }
  }
  return [...groups.values()].sort((a, b) => compareVersionKeys(a.key, b.key));
}

export function latestVersionKey(groups: VersionGroup[]): string | null {
  let latest: VersionGroup | null = null;
  for (const group of groups) {
    if (!latest || group.updatedAt > latest.updatedAt) {
      latest = group;
    }
  }
  return latest?.key ?? null;
}

export function isVersionKey(value: string): boolean {
  return value === BASE_VERSION || value === DISCARDED_VERSION || /^v\d+(?:\.\d+)?$/.test(value);
}
