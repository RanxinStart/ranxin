import axios from "axios";
import { computed, ref } from "vue";

const TOKEN_KEY = "ranxin_cfg_token";
// 禁用持久存储的嵌入环境也能浏览；登录仅在当前页面有效。
function readSavedToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}
function persistToken(value: string): void {
  try {
    if (value) localStorage.setItem(TOKEN_KEY, value);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* 内存态依然有效。 */
  }
}
// 此标识只用来管理内存中的私有草稿，不参与任何授权。
function draftAccount(value: string, fallback = ""): string {
  try {
    const segment = value.split(".")[1];
    if (segment) {
      const payload: { user_id?: unknown } = JSON.parse(
        atob(segment.replace(/-/g, "+").replace(/_/g, "/")),
      );
      if (
        typeof payload.user_id === "number" &&
        Number.isSafeInteger(payload.user_id) &&
        payload.user_id > 0
      )
        return `user:${payload.user_id}`;
    }
  } catch {
    // 无法辨认旧会话所属账号时，不恢复它的缓存。
  }
  return fallback ? `username:${fallback}` : "";
}

const token = ref<string>(readSavedToken());
const draftOwner = ref(draftAccount(token.value));
export const privateDraftOwner = computed(() => draftOwner.value);
const username = ref("");
const authVersion = ref(0);
export const sessionVersion = computed(() => authVersion.value);
export const authToken = computed(() => token.value);
export const isAuthenticated = computed(() => Boolean(token.value));
export const writeLoginOpen = ref(false);
export function getAuthToken(): string {
  return token.value;
}
export function requestWriteLogin(): void {
  if (!token.value) writeLoginOpen.value = true;
}
export function dismissWriteLogin(): void {
  writeLoginOpen.value = false;
}

export function isEmbeddedLogin(): boolean {
  return typeof window !== "undefined" && window.self !== window.top;
}

export async function login(user: string, password: string, signal?: AbortSignal): Promise<string> {
  if (isEmbeddedLogin()) throw new Error("请在独立页面登录");
  const { data } = await axios.post<{ token?: unknown }>(
    "/api/auth/login",
    {
      username: user,
      password,
    },
    { signal, timeout: 15_000 },
  );
  if (signal?.aborted) throw new Error("登录已取消");
  const received = data?.token;
  if (typeof received !== "string" || !received.trim()) {
    throw new Error("登录服务未返回有效身份");
  }
  draftOwner.value = draftAccount(received, user);
  token.value = received;
  authVersion.value++;
  username.value = user;
  persistToken(received);
  dismissWriteLogin();
  return received;
}

function clearSession(keepDraftOwner: boolean): void {
  if (!keepDraftOwner) draftOwner.value = "";
  token.value = "";
  authVersion.value++;
  username.value = "";
  persistToken("");
}

export function logout(): void {
  clearSession(false);
}

/** 只处理发起该请求的会话；迟到的 401 不得清掉刚登录的新身份。 */
export function clearAuthOnUnauthorized(rejected: string): boolean {
  if (!rejected || token.value !== rejected) return false;
  clearSession(true);
  return true;
}
export function useAuth() {
  return { token, username, isAuthenticated, login, logout };
}
