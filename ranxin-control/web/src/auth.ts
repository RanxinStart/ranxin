import { ref } from 'vue'
import { getMe, logout as apiLogout } from './api'

export const isAuthenticated = ref(false)
export const currentUser = ref<string | null>(null)

export async function checkAuth(): Promise<boolean> {
  try {
    const res = await getMe() as { data?: { username: string } }
    isAuthenticated.value = true
    currentUser.value = res.data?.username ?? null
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
