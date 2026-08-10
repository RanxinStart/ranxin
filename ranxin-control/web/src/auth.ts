import { ref } from 'vue'
import { getMe, logout as apiLogout } from './api'

/** 当前登录用户信息 */
export interface CurrentUser {
  user_id: number
  username: string
  role: string
}

export const isAuthenticated = ref(false)
export const currentUser = ref<CurrentUser | null>(null)

export async function checkAuth(): Promise<boolean> {
  try {
    const res = await getMe() as { data?: CurrentUser }
    isAuthenticated.value = true
    currentUser.value = res.data ?? null
    return true
  } catch {
    isAuthenticated.value = false
    currentUser.value = null
    return false
  }
}

export async function logout() {
  try {
    await apiLogout()
  } catch {
    // ignore
  }
  isAuthenticated.value = false
  currentUser.value = null
  window.location.href = '/login'
}
