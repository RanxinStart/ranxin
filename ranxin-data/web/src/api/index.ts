import axios from 'axios'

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
  list: () => apiClient.get('/assets'),
  get: (id: number) => apiClient.get(`/assets/${id}`),
  create: (data: any) => apiClient.post('/assets', data),
  update: (id: number, data: any) => apiClient.put(`/assets/${id}`, data),
  delete: (id: number) => apiClient.delete(`/assets/${id}`),
  tables: (id: number) => apiClient.get(`/assets/${id}/tables`),
  tableSchema: (id: number, table: string) => apiClient.get(`/assets/${id}/tables/${table}/schema`),
  tableData: (id: number, table: string, params: any) =>
    apiClient.get(`/assets/${id}/tables/${table}/data`, { params }),
}

// SQL 终端
export const queryApi = {
  execute: (assetId: number, sql: string, limit?: number) =>
    apiClient.post(`/query/${assetId}`, { sql, limit }),
}

// 导出任务
export const exportApi = {
  create: (data: any) => apiClient.post('/exports', data),
  list: () => apiClient.get('/exports'),
  get: (id: number) => apiClient.get(`/exports/${id}`),
  download: (id: number) => apiClient.get(`/exports/${id}/download`, { responseType: 'blob' }),
}

// 导入任务
export const importApi = {
  uploadChunk: (data: any) => apiClient.post('/imports/upload', data),
  create: (data: any) => apiClient.post('/imports', data),
  get: (id: number) => apiClient.get(`/imports/${id}`),
}

// 审计日志
export const auditApi = {
  list: (params: any) => apiClient.get('/audits', { params }),
}
