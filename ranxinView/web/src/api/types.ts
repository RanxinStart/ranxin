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
