import { ref } from "vue";
import type { CurrentUserDto } from "@/types/auth";
import { logout as apiLogout, getMe } from "./api";

/** 当前登录用户信息 */

export const isAuthenticated = ref(false);
export const currentUser = ref<CurrentUserDto | null>(null);

export async function checkAuth(): Promise<boolean> {
  try {
    const res = await getMe();
    isAuthenticated.value = true;
    currentUser.value = res.data ?? null;
    return true;
  } catch {
    isAuthenticated.value = false;
    currentUser.value = null;
    return false;
  }
}

export async function logout() {
  try {
    await apiLogout();
  } catch {
    // ignore
  }
  isAuthenticated.value = false;
  currentUser.value = null;
  window.location.href = "/login";
}
