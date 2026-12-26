import type { CacheOverview } from "@shared/cache";
import { client } from "@/api";

export async function fetchCacheOverviewApi(): Promise<CacheOverview> {
  return (await client.get<CacheOverview>("/cache")).data;
}
