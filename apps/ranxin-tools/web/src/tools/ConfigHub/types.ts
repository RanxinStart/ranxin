export type Severity = "error" | "warning" | "info";

export interface Issue {
  severity: Severity;
  code: string;
  message: string;
  line?: number;
  column?: number;
  output_id?: number;
  output_name?: string;
  pointer?: string;
}

export interface TreeNode {
  name: string;
  pointer: string;
  kind: "object" | "array" | "string" | "number" | "bool" | "null";
  preview?: string;
  children?: TreeNode[];
}

export interface ConfigSummary {
  id: number;
  name: string;
  extension: string;
  head_revision_id: number | null;
  active_revision_id: number | null;
  created_at: string;
  updated_at: string;
  output_count: number;
  status: "synced" | "draft" | "inactive";
  head_valid: boolean | null;
}

export interface RevisionSummary {
  id: number;
  revision_no: number;
  is_valid: boolean;
  is_head: boolean;
  is_active: boolean;
  note: string;
  created_at: string;
  issues: Issue[];
}

export interface RevisionDetail extends RevisionSummary {
  content: string;
}

export interface TokenView {
  id: number;
  output_id: number;
  label: string;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
  active: boolean;
  token: string | null;
  url: string | null;
}

export interface OutputView {
  id: number;
  config_id: number;
  name: string;
  pointer: string | null;
  include_key: boolean;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  tokens: TokenView[];
}

export interface ConfigDetail extends ConfigSummary {
  head: RevisionDetail | null;
  active: RevisionSummary | null;
  outputs: OutputView[];
  tree: TreeNode | null;
}

export interface SaveResult {
  revision_id: number;
  revision_no: number;
  head_revision_id: number | null;
  active_revision_id: number | null;
  activated: boolean;
  issues: Issue[];
}

export interface ValidateResult {
  valid: boolean;
  issues: Issue[];
  tree: TreeNode | null;
  head_revision_id: number | null;
  active_revision_id: number | null;
}

export interface PreviewResult {
  content: string;
  content_type: string;
}

export interface DiffResult {
  diff: string;
}

export type Extension = "yaml" | "yml" | "json";
