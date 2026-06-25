import axios, { AxiosError, InternalAxiosRequestConfig, AxiosResponse } from 'axios'
import { getToken, removeToken, isTokenExpired } from '@/utils/auth'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

const mcpApi = axios.create({
  baseURL: '/mcp',
  timeout: 30000,
})

let isRefreshing = false
let failedQueue: Array<{
  resolve: (value?: any) => void
  reject: (error?: any) => void
}> = []

const processQueue = (error: any, token?: string) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error)
    } else {
      prom.resolve(token)
    }
  })
  failedQueue = []
}

// Add auth token to requests
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getToken()
  if (token && !isTokenExpired(token)) {
    config.headers.Authorization = `Bearer ${token}`
  } else if (token && isTokenExpired(token)) {
    removeToken()
  }
  return config
})

// Response interceptor for handling 401 errors
api.interceptors.response.use(
  (response: AxiosResponse) => response,
  (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then(() => {
          return api(originalRequest)
        }).catch((err) => {
          return Promise.reject(err)
        })
      }

      originalRequest._retry = true
      isRefreshing = true

      removeToken()
      processQueue(new Error('Token expired'))
      isRefreshing = false

      if (window.location.pathname !== '/login') {
        window.location.href = '/login'
      }
    }

    return Promise.reject(error)
  }
)

// Auth APIs
export const authApi = {
  login: (username: string, password: string) =>
    api.post('/auth/login', { username, password }),
  verifyToken: () => api.post('/auth/verify'),
  listKeys: () => api.get('/auth/keys'),
  createKey: (label: string) => api.post('/auth/keys', { label }),
  revokeKey: (id: string) => api.delete(`/auth/keys/${id}`),
  rotateKey: (id: string) => api.post(`/auth/keys/${id}/rotate`),
}

// Memory APIs
export const memoriesApi = {
  list: (params: {
    pageSize?: number
    pageNum?: number
    projectName?: string
    kinds?: string
    clientName?: string
    source?: string
    apiKeyLabel?: string
    status?: string
  } = {}) => {
    const pageSize = params.pageSize || 20
    const pageNum = params.pageNum || 1
    const offset = (pageNum - 1) * pageSize
    let url = `/memories?limit=${pageSize}&offset=${offset}`
    if (params.projectName) url += `&project_name=${encodeURIComponent(params.projectName)}`
    if (params.kinds) url += `&kinds=${encodeURIComponent(params.kinds)}`
    if (params.clientName) url += `&client_name=${encodeURIComponent(params.clientName)}`
    if (params.source) url += `&source=${encodeURIComponent(params.source)}`
    if (params.apiKeyLabel) url += `&api_key_label=${encodeURIComponent(params.apiKeyLabel)}`
    if (params.status) url += `&status=${encodeURIComponent(params.status)}`
    return api.get(url)
  },
  search: (q: string, limit = 5, projectName = 'default', kinds?: string, clientName?: string, source?: string, apiKeyLabel?: string, status?: string) => {
    let url = `/memories/search?q=${encodeURIComponent(q)}&limit=${limit}&project_name=${encodeURIComponent(projectName)}`
    if (kinds) url += `&kinds=${encodeURIComponent(kinds)}`
    if (clientName) url += `&client_name=${encodeURIComponent(clientName)}`
    if (source) url += `&source=${encodeURIComponent(source)}`
    if (apiKeyLabel) url += `&api_key_label=${encodeURIComponent(apiKeyLabel)}`
    if (status) url += `&status=${encodeURIComponent(status)}`
    return api.get(url)
  },
  delete: (id: string, projectName = 'default') =>
    api.delete(`/memories/${id}?project_name=${encodeURIComponent(projectName)}`),
  deleteAll: (projectName = 'default') =>
    api.delete(`/memories?project_name=${encodeURIComponent(projectName)}`),
  feedback: (id: string, rating: number) =>
    api.post(`/memories/${id}/feedback`, { rating }),
}

// Health (uses absolute path, not prefixed by /api)
export const healthApi = {
  check: () => api.get('/health', { baseURL: '' }),
}

// Version
export const versionApi = {
  get: () => api.get('/version'),
  getMcp: () => mcpApi.get('/version'),
}

// Project Knowledge APIs
export const projectApi = {
  listProjects: (params: { pageSize?: number; pageNum?: number } = {}) => {
    const pageSize = params.pageSize || 50
    const pageNum = params.pageNum || 1
    const offset = (pageNum - 1) * pageSize
    return api.get(`/projects?limit=${pageSize}&offset=${offset}`)
  },
  uploadDocument: (projectName: string, content: string, title: string = '', metadata: any = {}) =>
    api.post(`/projects/${encodeURIComponent(projectName)}/documents`, { content, title, metadata }),
  listDocuments: (params: {
    projectName?: string
    pageSize?: number
    pageNum?: number
    status?: string
  } = {}) => {
    const pageSize = params.pageSize || 20
    const pageNum = params.pageNum || 1
    const offset = (pageNum - 1) * pageSize
    const projectName = params.projectName || 'default'
    let url = `/projects/${encodeURIComponent(projectName)}/documents?limit=${pageSize}&offset=${offset}`
    if (params.status) url += `&status=${encodeURIComponent(params.status)}`
    return api.get(url)
  },
  searchDocuments: (projectName: string, q: string, limit: number = 5, kinds?: string, clientName?: string, source?: string, apiKeyLabel?: string, status?: string) => {
    const params: any = { q, limit }
    if (kinds) params.kinds = kinds
    if (clientName) params.client_name = clientName
    if (source) params.source = source
    if (apiKeyLabel) params.api_key_label = apiKeyLabel
    if (status) params.status = status
    return api.post(`/projects/${encodeURIComponent(projectName)}/search`, params)
  },
  deleteDocument: (projectName: string, docId: string, wholeDoc: boolean = true) => {
    const url = `/projects/${encodeURIComponent(projectName)}/documents/${encodeURIComponent(docId)}`
    return api.delete(url, { params: wholeDoc ? { whole_doc: 'true' } : {} })
  },
  getDocumentDetail: (projectName: string, docId: string) =>
    api.get(`/projects/${encodeURIComponent(projectName)}/documents/${encodeURIComponent(docId)}`),
  createProject: (name: string, description: string = '') =>
    api.post('/projects', { name, description }),
  deleteProject: (projectName: string) =>
    api.delete(`/projects/${encodeURIComponent(projectName)}`),
}

export default api