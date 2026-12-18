import type { MapNode } from "@/types/map";

const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const nonPublicSuffixes = new Set(["localhost", "local", "internal", "test", "invalid", "example"]);

export function projectSites(project: Pick<MapNode, "metadata" | "routes"> | undefined) {
  if (!project) return [];
  const domains = [project.metadata?.domain, ...project.routes.flatMap((route) => route.domains)];
  const sites = new Map<string, { host: string; url: string }>();
  for (const value of domains) {
    if (!value || value.length > 260) continue;
    const host = value
      .trim()
      .toLowerCase()
      .replace(/^https:\/\//, "")
      .replace(/\/$/, "");
    if (!domainPattern.test(host) || nonPublicSuffixes.has(host.split(".").at(-1) ?? "")) continue;
    sites.set(host, { host, url: `https://${host}/` });
  }
  return [...sites.values()];
}
