import axios from 'axios'

const TOKEN_KEY = 'ranxin_cfg_token'

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || ''
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
}

export const cfgApi = axios.create({
  baseURL: '/api/cfg',
  timeout: 30000,
})

cfgApi.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

cfgApi.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const msg = error.response?.data?.error
    if (msg) error.message = msg
    return Promise.reject(error)
  }
)

export async function login(username: string, password: string): Promise<string> {
  const { data } = await axios.post('/api/auth/login', { username, password })
  setToken(data.token)
  return data.token
}

export function isUnauthorized(error: any): boolean {
  return error?.response?.status === 401
}
