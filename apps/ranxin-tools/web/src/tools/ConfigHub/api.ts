import axios from "axios";
import { clearAuthOnUnauthorized, getAuthToken, requestWriteLogin } from "../../auth/useAuth";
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

/**
 * 登录态已上移到全局 auth 模块（所有 app 共用一套登录系统）。
 * 这里保留 getToken/clearToken 的导出别名，兼容既有调用点。
 */
export {
  getAuthToken as getToken,
  login,
  logout as clearToken,
  logout,
} from "../../auth/useAuth";

export const cfgApi = axios.create({
  baseURL: "/api/cfg",
  timeout: 30000,
});

function needsWriteLogin(method: string | undefined, background: boolean | undefined) {
  return !background && !/^(get|head|options)$/i.test(method ?? "get");
}

cfgApi.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (!token) {
    if (needsWriteLogin(config.method, config.toolsBackgroundWrite)) requestWriteLogin();
    throw new Error("请登录后重新操作");
  }
  config.headers.Authorization = `Bearer ${token}`;
  return config;
});

cfgApi.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      const header = error.config?.headers?.get?.("Authorization");
      if (
        typeof header === "string" &&
        header.startsWith("Bearer ") &&
        clearAuthOnUnauthorized(header.slice(7)) &&
        needsWriteLogin(error.config?.method, error.config?.toolsBackgroundWrite)
      )
        requestWriteLogin();
    }
    const msg = error.response?.data?.error;
    if (msg) error.message = msg;
    return Promise.reject(error);
  },
);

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
  validateContent: (id: number, content: string, background = false) =>
    cfgApi.post(
      `/configs/${id}/validate`,
      { content },
      { toolsBackgroundWrite: background },
    ) as unknown as Promise<ValidateResult>,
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
