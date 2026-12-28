import type {
  AutomationKind,
  AutomationRun,
  AutomationRunSnapshot,
  AutomationState,
} from "@shared/automation";
import { client } from "@/api";

export interface ScriptShortcut {
  id: string;
  name: string;
  kind: AutomationKind;
  revision: number;
  running: boolean;
  ready: boolean;
}

export async function fetchScriptShortcuts() {
  return (await client.get<ScriptShortcut[]>("/automation/shortcuts")).data;
}

export async function quickRunScript(script: ScriptShortcut) {
  return (
    await client.post<{ run: AutomationRun }>(
      "/automation/runs",
      {
        scriptId: script.id,
        revision: script.revision,
        quick: true,
        values: {},
      },
      { headers: { "x-ranxin-action": "automation-run" } },
    )
  ).data.run;
}

export async function fetchAutomationState(): Promise<AutomationState> {
  return (await client.get<AutomationState>("/automation/state")).data;
}

export async function fetchAutomationRunApi(runId: string): Promise<AutomationRunSnapshot> {
  return (await client.get<AutomationRunSnapshot>(`/automation/runs/${encodeURIComponent(runId)}`))
    .data;
}

export async function startAutomationRunApi(
  scriptId: string,
  revision: number,
  values: Record<string, string>,
  useSavedSecrets = false,
  rememberSecrets = false,
): Promise<AutomationRun> {
  return (
    await client.post<{ run: AutomationRun }>(
      "/automation/runs",
      {
        scriptId,
        revision,
        values,
        ...(useSavedSecrets ? { useSavedSecrets } : {}),
        ...(rememberSecrets ? { rememberSecrets } : {}),
      },
      { headers: { "x-ranxin-action": "automation-run" } },
    )
  ).data.run;
}

export async function stopAutomationRunApi(runId: string): Promise<AutomationRun> {
  return (
    await client.post<{ run: AutomationRun }>(
      "/automation/runs/" + encodeURIComponent(runId) + "/stop",
      {},
      { headers: { "x-ranxin-action": "automation-run" } },
    )
  ).data.run;
}

export async function saveAutomationEnvironment(
  scriptId: string,
  revision: number,
  values: Record<string, string>,
): Promise<string[]> {
  return (
    await client.put<{ savedSecrets: string[] }>(
      "/automation/scripts/" + encodeURIComponent(scriptId) + "/environment",
      { revision, values },
      { headers: { "x-ranxin-action": "automation-write" } },
    )
  ).data.savedSecrets;
}
