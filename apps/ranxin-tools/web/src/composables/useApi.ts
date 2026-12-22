import axios from "axios";
import {
  clearAuthOnUnauthorized,
  getAuthToken,
  requestWriteLogin,
  sessionVersion,
} from "../auth/useAuth";

declare module "axios" {
  interface AxiosRequestConfig {
    /** 后台保存不得自行弹登录窗。 */
    toolsBackgroundWrite?: boolean;
    toolsSessionVersion?: number;
  }
}
export const apiClient = axios.create({ baseURL: "/api", timeout: 30000 });
const safeMethods = new Set(["get", "head", "options"]);
apiClient.interceptors.request.use((config) => {
  // 只给同源业务 API 附带身份，预签名的第三方上传请求不走此客户端。
  const target = new URL(axios.getUri(config), window.location.origin);
  if (target.origin !== window.location.origin || !target.pathname.startsWith("/api/")) {
    throw new Error("仅支持同源工具接口");
  }
  if (
    config.toolsSessionVersion !== undefined &&
    config.toolsSessionVersion !== sessionVersion.value
  )
    throw new Error("登录身份已改变，未保存");
  const token = getAuthToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  else if (!safeMethods.has((config.method ?? "get").toLowerCase())) {
    if (!config.toolsBackgroundWrite) requestWriteLogin();
    throw new Error("未写入：请先登录，再重新执行这项操作");
  }
  return config;
});
apiClient.interceptors.response.use(
  (response) => {
    // SPA 预览没有代理 API 时可能回 200 HTML；不要将入口页面当业务数据。
    if (/^text\/html(?:\s*;|$)/i.test(String(response.headers["content-type"] ?? ""))) {
      throw new Error("当前预览未连接工具 API，请在已连接服务的页面操作");
    }
    return response.data;
  },
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const header = error.config?.headers?.get?.("Authorization");
      const rejected =
        typeof header === "string" && header.startsWith("Bearer ") ? header.slice(7) : "";
      const current = clearAuthOnUnauthorized(rejected);
      if (current && !error.config?.toolsBackgroundWrite) requestWriteLogin();
      error.message = "登录已失效，未保存。请登录后重新操作";
    } else if (error.response?.data?.error) {
      error.message = error.response.data.error;
    }
    // 不记录 Axios 配置：其中可能有身份、正文或私有上传地址。
    return Promise.reject(axios.isAxiosError(error) ? new Error(error.message) : error);
  },
);
