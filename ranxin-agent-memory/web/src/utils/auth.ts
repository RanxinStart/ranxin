import dayjs from '@/utils/dayjs'

const TOKEN_KEY = 'admin_token'

interface TokenPayload {
  sub: string
  exp: number
}

export const getToken = (): string | null => {
  return localStorage.getItem(TOKEN_KEY)
}

export const setToken = (token: string): void => {
  localStorage.setItem(TOKEN_KEY, token)
}

export const removeToken = (): void => {
  localStorage.removeItem(TOKEN_KEY)
}

const decodeJwt = (token: string): TokenPayload | null => {
  try {
    const base64Url = token.split('.')[1]
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
    const jsonPayload = decodeURIComponent(window.atob(base64).split('').map((c) => {
      return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)
    }).join(''))
    return JSON.parse(jsonPayload) as TokenPayload
  } catch {
    return null
  }
}

export const isTokenExpired = (token: string): boolean => {
  const decoded = decodeJwt(token)
  if (!decoded || !decoded.exp) {
    return true
  }
  const expiryDate = dayjs.unix(decoded.exp)
  return expiryDate.isBefore(dayjs())
}

export const isAuthenticated = (): boolean => {
  const token = getToken()
  return !!token && !isTokenExpired(token)
}

export const getTokenExpiry = (token: string): dayjs.Dayjs | null => {
  const decoded = decodeJwt(token)
  if (!decoded || !decoded.exp) {
    return null
  }
  return dayjs.unix(decoded.exp)
}
