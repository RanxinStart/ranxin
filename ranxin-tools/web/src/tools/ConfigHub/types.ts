export type SnippetKind = 'ruleset' | 'dns' | 'groups' | 'raw'

export interface Snippet {
  id: number
  kind: SnippetKind
  name: string
  description: string
  content: string
  tags: string[]
  created_at: string
  updated_at: string
}

export interface SnippetVersion {
  id: number
  snippet_id: number
  content: string
  note: string
  created_at: string
}

export interface SnippetRef {
  snippet: string
}

export type RuleItem =
  | { line: string }
  | { ruleset: string; policy: string }

export interface Layout {
  header?: SnippetRef | null
  dns?: SnippetRef | null
  groups: SnippetRef[]
  providers: string[]
  rules: RuleItem[]
}

export interface Profile {
  id: number
  name: string
  format: string
  layout: Layout
  variables: Record<string, string>
  created_at: string
  updated_at: string
}

export interface ProfileVersion {
  id: number
  profile_id: number
  layout: Layout
  rendered: string
  note: string
  published: boolean
  created_at: string
}

export type Severity = 'error' | 'warning' | 'info'

export interface Issue {
  severity: Severity
  code: string
  message: string
  line?: number
}

export interface TokenView {
  id: number
  scope_type: 'profile' | 'snippet'
  scope_id: number
  label: string
  expires_at: string | null
  revoked: boolean
  last_used_at: string | null
  created_at: string
}

export interface ImportSnippet {
  kind: SnippetKind
  suggested_name: string
  content: string
}

export interface ImportResult {
  snippets: ImportSnippet[]
  layout: Layout
  warnings: string[]
}
