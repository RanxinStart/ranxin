import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

api.interceptors.response.use(
  (response) => response.data,
  (error) => {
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
