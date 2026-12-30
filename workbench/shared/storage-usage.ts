export const storageRefreshMs = 30_000;

export type VolumeCapacity = {
  id: string;
  label: string;
  totalBytes: number;
  freeBytes: number;
};

export type StorageUsage =
  | { state: "loading" | "unavailable" | "unsupported" }
  | { state: "ready" | "stale"; at: number; volumes: VolumeCapacity[]; partial: boolean };
