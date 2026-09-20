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

// 详情响应（后端返回完整字段，含 content 与 version）
export interface DocDetail extends DocEntry {
  content: string;
  version: number;
}

// 版本完整快照（含 content，对应 GET /api/docs/{slug}/versions/{version}）
export interface DocVersionDetail {
  version: number;
  title: string;
  category: string;
  summary: string;
  status: string;
  tags: string[];
  content: string;
  actor: string;
  created_at: string;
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
  version: number | null;
  description: string;
  created_at: string;
}

// ── Cyberpunk Gallery ──────────────────────────────────────────

// 画廊照片日记（对应 GET /api/photos 返回格式，COS 存储）
export interface CyberpunkPhoto {
  id: number;
  cos_key: string;
  cos_url: string;
  filename: string;
  title: string;
  description: string;          // 日记正文
  diary_date: string | null;    // 日记日期（YYYY-MM-DD），null 回退 created_at
  width: number;
  height: number;
  size_bytes: number;
  mime_type: string;
  sort_order: number;
  status: string;   // active | hidden | deleted
  source: string;   // manual | mcp（MCP 自动处理预留）
  uploaded_by: string;
  created_at: string;
  updated_at: string;
}

export interface UploadPhotoRequest {
  filename: string;
  content_type: string;
  data_base64: string;
  title?: string;
  description?: string;
  diary_date?: string;          // 缺省为上传当天
  width?: number;
  height?: number;
}

export interface UpdatePhotoRequest {
  title?: string;
  description?: string;
  diary_date?: string;          // 空串 = 清空日期
  sort_order?: number;
  status?: string;
}
