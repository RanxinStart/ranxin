import axios from 'axios'
import type { McpConnectionTarget, McpService, McpServiceRequest, McpTool } from './types/mcp'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  withCredentials: true,
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    // 401 统一交给路由守卫处理，避免在登录页/守卫初始化时产生循环重定向
    const message = error.response?.data?.error || error.message || '请求失败'
    return Promise.reject(new Error(message))
  }
)

export default api

interface NavigationProject {
  display_name: string
  domain: string
  extra_domains?: string[]
  status: string
}

export async function getNavigationProjects(): Promise<NavigationProject[]> {
  const res = await api.get('/projects') as { data: NavigationProject[] }
  return res.data
}

// Git 分支管理
export const getGitStatus = () => api.get('/git/status')
export const pullGitRepo = () => api.post('/git/pull', {})

// 鉴权
export const login = (username: string, password: string) =>
  api.post('/auth/login', { username, password })
export const logout = () => api.post('/auth/logout', {})

export const getOAuthGrants = () => api.get('/oauth/grants')
export const getOAuthResources = () => api.get('/oauth/grants/resources')
export const revokeOAuthGrant = (id: string) => api.post(`/oauth/grants/${id}/revoke`, {})
export const getOAuthConsent = (requestId: string) => api.get('/oauth/consent', { baseURL: '/', params: { request_id: requestId } })
export const decideOAuthConsent = (requestId: string, csrfToken: string, approve: boolean) =>
  api.post('/oauth/consent', { request_id: requestId, csrf_token: csrfToken, approve }, { baseURL: '/' })
export const getDashboard = () => api.get('/dashboard')
export const getMe = () => api.get('/auth/me')

// 用户管理
export const getUsers = () => api.get('/users')
export const createUser = (username: string, password: string, role: string) =>
  api.post('/users', { username, password, role })
export const updateUser = (id: number, data: { username?: string; role?: string; is_active?: boolean }) =>
  api.put(`/users/${id}`, data)
export const deleteUser = (id: number) => api.delete(`/users/${id}`)
export const changeUserPassword = (id: number, password: string) =>
  api.put(`/users/${id}/password`, { password })

// 登录日志
export const getLoginLogs = (params: { page?: number; size?: number; user_id?: number; success?: boolean }) =>
  api.get('/login-logs', { params })

// API Key 管理
export const getApiKeys = () => api.get('/api-keys')
export const createApiKey = (client_name: string, grants: Array<{resource:string;target:string;scopes:string[]}>, expires_at: string) =>
  api.post('/api-keys', { client_name, policy_mode: "scoped", grants, expires_at })
export const revokeApiKey = (id: number) => api.post(`/api-keys/${id}/revoke`, {})
/** 回显 API Key 明文（仅 super_admin；存量 Key 无加密存档时后端报错） */
export const revealApiKey = async (id: number) => {
  const res = await api.get(`/api-keys/${id}/key`) as { data: { api_key: string } }
  return res.data
}

export const getRootApiKey = () => api.get('/api-keys/root')

export const rotateRootApiKey = () => api.post('/api-keys/root/rotate', {})

export const getConfigVersion = (id: number) => api.get(`/config/versions/${id}`)

type ApiResponse<T> = { success: boolean; data: T }
export const getMcpServices = () => api.get('/mcp/services') as unknown as Promise<ApiResponse<McpService[]>>
export const getMcpProjects = () => api.get('/projects') as unknown as Promise<ApiResponse<Array<{ id: number; name: string; display_name: string; domain: string }>>>
export const getMcpTools = (service_id?: number) => api.get('/mcp/tools', { params: { service_id } }) as unknown as Promise<ApiResponse<McpTool[]>>
export const getMcpConnectionTargets = () => api.get('/mcp/connection-targets') as unknown as Promise<ApiResponse<McpConnectionTarget[]>>
export const createMcpService = (data: McpServiceRequest) => api.post('/mcp/services', data) as unknown as Promise<ApiResponse<McpService>>
export const updateMcpService = (id: number, data: McpServiceRequest) => api.put(`/mcp/services/${id}`, data) as unknown as Promise<ApiResponse<McpService>>
export const unregisterMcpService = (id: number) => api.delete(`/mcp/services/${id}`)

export const rotateClientApiKey = (id:number) => api.post(`/api-keys/${id}/rotate`, {})
