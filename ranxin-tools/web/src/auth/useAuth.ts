import axios from "axios";
import { computed, ref } from "vue";

const TOKEN_KEY = "ranxin_cfg_token";

/**
 * 全局登录态。所有桌面 app 共用同一份 token 与登录状态，
 * 任一处登录/登出都会同步反映到其它 app。
 */
const token = ref<string>(localStorage.getItem(TOKEN_KEY) ?? "");
const username = ref<string>("");

export const authToken = computed(() => token.value);
export const isAuthenticated = computed(() => Boolean(token.value));

export function getAuthToken(): string {
  return token.value;
}

export async function login(user: string, password: string): Promise<string> {
  const { data } = await axios.post<{ token: string }>("/api/auth/login", {
    username: user,
    password,
  });
  token.value = data.token;
  username.value = user;
  localStorage.setItem(TOKEN_KEY, data.token);
  return data.token;
}

export function logout(): void {
  token.value = "";
  username.value = "";
  localStorage.removeItem(TOKEN_KEY);
}

/** 401 时由 API 层调用，统一清除全局登录态 */
export function clearAuthOnUnauthorized(): void {
  logout();
}

export function useAuth() {
  return { token, username, isAuthenticated, login, logout };
}
