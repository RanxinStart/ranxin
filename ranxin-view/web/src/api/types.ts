// API types matching the backend response format (snake_case)

export interface CategoryEntry {
  slug: string;
  title: string;
  icon: string;
  description: string;
  dir_path: string;
  doc_count: number;
}

export interface DocEntry {
  slug: string;
  title: string;
  date: string;
  tags: string[];
  category: string;
  cover: string | null;
  summary: string;
  status: string;
  file_path: string;
}

export interface CreateDocRequest {
  title: string;
  category: string;
  tags?: string[];
  status?: string;
  content: string;
}

export interface UpdateDocRequest {
  title?: string;
  tags?: string[];
  status?: string;
  content?: string;
}

// 操作审计日志条目（对应 GET /api/audit-logs 返回格式）
export interface AuditLog {
  doc_slug: string;
  doc_title: string;
  action: string;
  actor: string;
  version: number;
  description: string;
  created_at: string;
}
