import type { Action, Entry, Registry } from "@shared/registry";
import { client } from "@/api";

export async function loadRegistry() {
  return (await client.get<Registry>("/registry")).data;
}
export async function saveRegistry(action: Action, entry: Entry, revision: string) {
  return (
    await client.post<Registry>(
      "/registry",
      { action, entry, revision },
      { headers: { "x-ranxin-action": "registry" } },
    )
  ).data;
}
