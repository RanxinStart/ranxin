export interface ExternalServicePanel {
  version: 1;
  entries: { id: string; label: string; url: string }[];
  serviceTitle: string;
  serviceChecks?: { id: string; label: string }[];
  entriesTitle?: string;
  batch?: {
    title: string;
    option?: string;
    description: string;
    monitorEntry?: string;
  };
}
export interface ServiceEnvironment {
  id: string;
  label: string;
  file: string;
  available: boolean;
  mode: string;
  mock?: boolean;
  addresses: { label: string; value: string }[];
}
export type BatchCheck = "running" | "stopped" | "starting" | "unknown";
