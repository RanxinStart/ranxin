import axios from 'axios'

interface Asset {
  id: number
  project_name: string
  db_host: string
  db_port: number
  db_schema: string
  db_user: string
  db_kind: string
  description: string | null
  created_at: string
}

interface Table {
  name: string
  comment: string | null
  row_count: number | null
}

interface Column {
  name: string
  data_type: string
  is_nullable: boolean
  default: string | null
  comment: string | null
}

interface TableData {
  columns: string[]
  rows: Record<string, unknown>[]
  total: number
}

interface QueryResult {
  columns: string[]
  rows: Record<string, unknown>[]
  affected_rows: number
  elapsed_ms: number
}

interface ImportResult {
  id: number
  status: string
  error_log: string | null
  affected_rows: number
}

interface ExportJob {
  id: number
  task_name: string
  operator: string
  target_project: string
  target_db: string
  export_kind: string
  status: 'running' | 'success' | 'failed'
  file_path: string | null
  file_size: number
  error_log: string | null
  created_at: string
  completed_at: string | null
}

interface AuditLog {
  id: number
  operator: string
  ip_address: string
  target_project: string
  target_db: string
  action: string
  executed_sql: string
  affected_rows: number
  risk_level: string
  created_at: string
}

export const apiClient = axios.create({
  baseURL: '/api',
  timeout: 30000,
  withCredentials: true,
})

apiClient.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const data = error.response?.data
    const message = data?.message || data?.error || error.message || '请求失败'
    return Promise.reject(new Error(message))
  }
)

// 鉴权
export const authApi = {
  login: (username: string, password: string) =>
    apiClient.post('/auth/login', { username, password }),
  logout: () => apiClient.post('/auth/logout', {}),
  me: () => apiClient.get('/auth/me'),
}

// 资产管理
export const assetApi = {
  list: () => apiClient.get<unknown, Asset[]>('/assets'),
  get: (id: number) => apiClient.get<unknown, Asset>(`/assets/${id}`),
  create: (data: any) => apiClient.post('/assets', data),
  update: (id: number, data: any) => apiClient.put(`/assets/${id}`, data),
  delete: (id: number) => apiClient.delete(`/assets/${id}`),
  tables: (id: number) => apiClient.get<unknown, Table[]>(`/assets/${id}/tables`),
  tableSchema: (id: number, table: string) => apiClient.get<unknown, Column[]>(`/assets/${id}/tables/${table}/schema`),
  tableData: (id: number, table: string, params: any) =>
    apiClient.get<unknown, TableData>(`/assets/${id}/tables/${table}/data`, { params }),
}

// SQL 终端
export const queryApi = {
  execute: (assetId: number, sql: string, limit?: number) =>
    apiClient.post<unknown, QueryResult>(`/query/${assetId}`, { sql, limit }),
}

// 导出任务
export const exportApi = {
  create: (data: any) => apiClient.post('/exports', data),
  list: () => apiClient.get<unknown, ExportJob[]>('/exports'),
  get: (id: number) => apiClient.get(`/exports/${id}`),
  download: (id: number) => apiClient.get<unknown, Blob>(`/exports/${id}/download`, { responseType: 'blob' }),
}

// 导入任务
export const importApi = {
  uploadChunk: (data: any) => apiClient.post('/imports/upload', data),
  create: (data: any) => apiClient.post<unknown, ImportResult>('/imports', data),
  get: (id: number) => apiClient.get(`/imports/${id}`),
}

// 审计日志
export const auditApi = {
  list: (params: any) => apiClient.get<unknown, AuditLog[]>('/audits', { params }),
}
