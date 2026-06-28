import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
  withCredentials: true,
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      window.location.href = '/login'
    }
    const message = error.response?.data?.error || error.message || '请求失败'
    return Promise.reject(new Error(message))
  }
)

export interface ApiResponse<T = unknown> {
  success: boolean
  data: T
  error?: string
}

export default api

// Git 分支管理
export const getGitStatus = () => api.get('/git/status')
export const pullGitRepo = () => api.post('/git/pull', {})

// 鉴权
export const login = (username: string, password: string) =>
  api.post('/auth/login', { username, password })
export const logout = () => api.post('/auth/logout', {})
export const getMe = () => api.get('/auth/me')
