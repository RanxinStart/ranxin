export interface Memory {
  id: string
  project_name?: string
  content: string
  memory_kind?: string
  source?: string
  credibility?: number
  use_count?: number
  success_count?: number
  fail_count?: number
  metadata?: Record<string, unknown>
  created_at: string
  score?: number
  client_name?: string
  api_key_label?: string
}

export interface ProjectItem {
  id: string
  name: string
  description?: string
  created_at?: string
}

export interface ProjectDocument {
  doc_id: string
  title: string
  status: string
  chunk_count: number
  created_at: string
  updated_at: string
}

export interface ProjectChunk {
  id: string
  content: string
  metadata?: {
    heading?: string
    chunk_index?: number
    [key: string]: unknown
  }
  memory_kind?: string
  created_at: string
}

export interface SelectOption {
  value: string
  label: string
}

export type BadgeTone = 'neutral' | 'sakura' | 'sky' | 'gold' | 'ok' | 'warn' | 'alert' | 'violet'

export interface MetaItem {
  label: string
  value: string | number
  mono?: boolean
  tone?: 'ok' | 'warn' | 'alert' | 'sakura' | 'sky'
}
