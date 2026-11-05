import axios from "axios";
import type {
  ConfigDetail,
  ConfigSummary,
  DiffResult,
  Extension,
  OutputView,
  PreviewResult,
  RevisionDetail,
  RevisionSummary,
  SaveResult,
  TokenView,
  ValidateResult,
} from "./types";

const TOKEN_KEY = "ranxin_cfg_token";

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export const cfgApi = axios.create({
  baseURL: "/api/cfg",
  timeout: 30000,
});

cfgApi.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

cfgApi.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const msg = error.response?.data?.error;
    if (msg) error.message = msg;
    return Promise.reject(error);
  },
);

export async function login(username: string, password: string): Promise<string> {
  const { data } = await axios.post("/api/auth/login", { username, password });
  setToken(data.token);
  return data.token;
}

type ErrorResponse = { status?: number; data?: { error?: string } };

function getResponse(error: unknown): ErrorResponse | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  return (error as { response?: ErrorResponse }).response;
}

export function isUnauthorized(error: unknown): boolean {
  return getResponse(error)?.status === 401;
}

export function errorMessage(error: unknown): string {
  const responseError = getResponse(error)?.data?.error;
  if (responseError) return responseError;
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  return "请求失败";
}

const get = <T>(url: string, params?: Record<string, unknown>) =>
  cfgApi.get(url, { params }) as unknown as Promise<T>;
const post = <T>(url: string, data?: unknown) => cfgApi.post(url, data) as unknown as Promise<T>;
const patch = <T>(url: string, data?: unknown) => cfgApi.patch(url, data) as unknown as Promise<T>;
const put = <T>(url: string, data?: unknown) => cfgApi.put(url, data) as unknown as Promise<T>;
const del = <T>(url: string) => cfgApi.delete(url) as unknown as Promise<T>;

export const cfg = {
  listConfigs: () => get<ConfigSummary[]>("/configs"),
  getConfig: (id: number) => get<ConfigDetail>(`/configs/${id}`),
  createConfig: (payload: {
    name: string;
    extension: Extension;
    content?: string;
    note?: string;
  }) => post<ConfigDetail>("/configs", payload),
  renameConfig: (id: number, name: string) => patch<ConfigDetail>(`/configs/${id}`, { name }),
  deleteConfig: (id: number) => del<{ ok: boolean }>(`/configs/${id}`),
  saveContent: (
    id: number,
    payload: { content: string; expected_head_revision_id: number | null; note?: string },
  ) => put<SaveResult>(`/configs/${id}/content`, payload),
  validateContent: (id: number, content: string) =>
    post<ValidateResult>(`/configs/${id}/validate`, { content }),
  listRevisions: (id: number) => get<RevisionSummary[]>(`/configs/${id}/revisions`),
  getRevision: (id: number, rid: number) => get<RevisionDetail>(`/configs/${id}/revisions/${rid}`),
  diffRevisions: (id: number, from: number, to: number) =>
    get<DiffResult>(`/configs/${id}/diff`, { from, to }),
  restoreRevision: (
    id: number,
    payload: { revision_id: number; expected_head_revision_id: number | null },
  ) => post<SaveResult>(`/configs/${id}/restore`, payload),
  listOutputs: (id: number) => get<OutputView[]>(`/configs/${id}/outputs`),
  createOutput: (
    id: number,
    payload: {
      name: string;
      pointer: string | null;
      include_key: boolean;
      enabled: boolean;
    },
  ) => post<OutputView>(`/configs/${id}/outputs`, payload),
  updateOutput: (
    outputId: number,
    payload: {
      name?: string;
      pointer?: string | null;
      include_key?: boolean;
      enabled?: boolean;
    },
  ) => patch<OutputView>(`/outputs/${outputId}`, payload),
  deleteOutput: (outputId: number) => del<{ ok: boolean }>(`/outputs/${outputId}`),
  previewOutput: (outputId: number, revisionId?: number | null) =>
    post<PreviewResult>(`/outputs/${outputId}/preview`, {
      revision_id: revisionId ?? null,
    }),
  listTokens: (outputId: number) => get<TokenView[]>(`/outputs/${outputId}/tokens`),
  createToken: (outputId: number, label?: string) =>
    post<TokenView>(`/outputs/${outputId}/tokens`, { label: label || "" }),
  rotateToken: (tokenId: number) => post<TokenView>(`/tokens/${tokenId}/rotate`),
  revokeToken: (tokenId: number) => post<TokenView>(`/tokens/${tokenId}/revoke`),
};
