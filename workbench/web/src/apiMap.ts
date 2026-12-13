import type { InsightSource, Insights, Location } from "@shared/insights";
import { client } from "@/api";

export async function fetchInsights(signal: AbortSignal) {
  return (await client.get<Insights>("/insights", { signal, timeout: 90000 })).data;
}

export async function fetchInsightSource(where: Location, signal: AbortSignal) {
  const { path, line } = where;
  return (await client.get<InsightSource>("/insights/source", { params: { path, line }, signal }))
    .data;
}

export async function fetchMapHistory(base: string, head: string, signal: AbortSignal) {
  return (
    await client.get<{ files: { path: string; status: string; oldPath?: string }[] }>("/git", {
      params: { base, head },
      signal,
    })
  ).data.files;
}
