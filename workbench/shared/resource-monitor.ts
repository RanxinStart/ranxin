export type StorageActivity = {
  name: string;
  readBytesPerSecond: number;
  writeBytesPerSecond: number;
  readOperationsPerSecond: number;
  writeOperationsPerSecond: number;
};

export type NetworkActivity = {
  name: string;
  receiveBytesPerSecond: number;
  sendBytesPerSecond: number;
};

export type HostActivity = {
  at: number;
  disks: StorageActivity[] | null;
  network: NetworkActivity[] | null;
  availableMemoryBytes: number | null;
  paging: { usedBytes: number; totalBytes: number } | null;
  processes: number | null;
};

export const hostActivityRefreshMs = 4000;
