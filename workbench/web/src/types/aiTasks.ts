export type CheckStatus = "passed" | "failed" | "uncovered" | "unavailable";
export interface CheckResultDto {
  id: string;
  at: string;
  source: string;
  origin: "local" | "cnb" | "imported";
  baseline?: string;
  to?: string;
  freshness: "stale" | "same" | "unknown";
  status: "passed" | "failed" | "partial" | "error" | "no-changes";
  errorCode?: string;
  fileCount: number;
  evidence?: { taskId: string; matchedFiles: number; checkIndexes: number[] };
  checks: {
    project: string;
    action?: string;
    status: CheckStatus;
    reason: string;
    exitCode?: number | null;
  }[];
}

export type UserTaskStatus = "draft" | "pending" | "queued";

export interface ActivityDto {
  invalid: number;
  tasks: {
    id: string;
    displayName?: string;
    summary?: string;
    source?: "user";
    readOnly?: boolean;
    manualClosure?: { source: "user"; reason: "lease-expired" };
    updatedAt: string;
    owner: string;
    status: "draft" | "pending" | "queued" | "active" | "done" | "cancelled";
    baseline: string | null;
    conflicts: string[];
    leaseUntil: string | null;
    pathCount: number;
    checkId: string | null;
    coverage: "none" | "unknown" | "executed" | "outside" | "unchecked";
  }[];
  results: CheckResultDto[];
  /** 待分配用户任务的优先顺序（仅包含仍待分配的任务 ID）。 */
  userOrder?: string[];
}

export interface CoverageDto {
  skipped: number;
  links: number;
  metadataOnly: number;
}

export interface BaselineReportDto {
  since: string;
  until: string;
  from: string;
  to: string;
  affected: string[];
  checks: string[];
  changes: { path: string; project: string; status: "A" | "D" | "M" }[];
  coverage: { before: CoverageDto | null; after: CoverageDto | null };
  recorded: { before: number; after: number };
  limitations: string[];
}
