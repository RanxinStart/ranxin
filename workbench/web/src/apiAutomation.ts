import type { AutomationRunSnapshot, AutomationState } from "@shared/automation";
import { client } from "@/api";

export async function fetchAutomationState(): Promise<AutomationState> {
  return (await client.get<AutomationState>("/automation/state")).data;
}

export async function fetchAutomationRunApi(runId: string): Promise<AutomationRunSnapshot> {
  return (await client.get<AutomationRunSnapshot>(`/automation/runs/${encodeURIComponent(runId)}`))
    .data;
}
