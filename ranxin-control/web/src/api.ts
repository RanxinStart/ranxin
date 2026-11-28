import axios, { type AxiosRequestConfig } from "axios";
import type { AuditLogDto } from "@/types/audit";
import type { CurrentUserDto, LoginLogPageDto, UserDto } from "@/types/auth";
import type { ConfigPreviewDto, ConfigVersionDetailDto, ConfigVersionDto } from "@/types/config";
import type { ApiKeyDto, IssuedApiKeyDto, RootKeyDto } from "@/types/credentials";
import type { DashboardStatsDto } from "@/types/dashboard";
import type { DiscoveredServiceDto } from "@/types/discovery";
import type { FileObjectDto } from "@/types/files";
import type { GitPullDto, GitStatusDto } from "@/types/git";
import type { HttpAgentServiceDto } from "@/types/http-agent";
import type { LifecycleEventDto } from "@/types/lifecycle";
import type {
  McpCallDto,
  McpConnectionTargetDto,
  McpJobDto,
  McpProfileDto,
  McpServiceDto,
  McpServiceRequestDto,
  McpToolDto,
} from "@/types/mcp";
import type { OAuthConsentDto, OAuthGrantDto, OAuthResourceDto } from "@/types/oauth";
import type {
  ProjectDetailResponseDto,
  ProjectSummaryDto,
  ProjectWriteRequestDto,
} from "@/types/project";
import type { SignerClaimDto, SignerDto, SignerRequestDto, SignerUpdateDto } from "@/types/signers";

const client = axios.create({
  baseURL: "/api",
  timeout: 30000,
  withCredentials: true,
});

client.interceptors.response.use(
  (response) => response.data,
  (error: unknown) => {
    if (axios.isAxiosError<{ error?: unknown }>(error)) {
      const message = error.response?.data?.error;
      return Promise.reject(
        new Error(typeof message === "string" && message ? message : error.message || "请求失败"),
      );
    }
    return Promise.reject(error instanceof Error ? error : new Error("请求失败"));
  },
);

interface ApiResponse<T> {
  success: boolean;
  data: T;
}

function read<T>(url: string, config?: AxiosRequestConfig) {
  return client.get<unknown, ApiResponse<T>>(url, config);
}

export const getProjects = () => read<ProjectSummaryDto[]>("/projects");
export const getProject = (id: number) => read<ProjectDetailResponseDto>(`/projects/${id}`);
export const createProject = (payload: ProjectWriteRequestDto) => client.post("/projects", payload);
export const updateProject = (id: number, payload: ProjectWriteRequestDto) =>
  client.put(`/projects/${id}`, payload);
export const unregisterProject = (id: number) => client.delete(`/projects/${id}`);
export const getNavigationProjects = async () => (await getProjects()).data;

export const getGitStatus = () => read<GitStatusDto>("/git/status");
export const pullGitRepo = () => client.post<unknown, ApiResponse<GitPullDto>>("/git/pull", {});
export const getDashboard = () => read<DashboardStatsDto>("/dashboard");
export const getFileObjects = () => read<FileObjectDto[]>("/files");
export const getAuditLogs = () => read<AuditLogDto[]>("/audit");
export const getHttpAgentCatalog = () => read<HttpAgentServiceDto[]>("/http-agent/catalog");
export const refreshHttpAgentCatalog = () =>
  client.post<unknown, ApiResponse<HttpAgentServiceDto[]>>("/http-agent/catalog");
export const getHttpAgentSignerAudit = () => read<AuditLogDto[]>("/http-agent/signer-audit");

export const getDiscoveredServices = () => read<DiscoveredServiceDto[]>("/discovery");
export const importDiscoveredServices = (services: string[], status: "registered" | "online") =>
  client.post("/discovery/import", { services, status });

export const login = (username: string, password: string) =>
  client.post("/auth/login", { username, password });
export const logout = () => client.post("/auth/logout", {});
export const getMe = () => read<CurrentUserDto | null>("/auth/me");
export const getOAuthGrants = () => read<OAuthGrantDto[]>("/oauth/grants");
export const getOAuthResources = () => read<OAuthResourceDto[]>("/oauth/grants/resources");
export const revokeOAuthGrant = (id: string) => client.post(`/oauth/grants/${id}/revoke`, {});
export const getOAuthConsent = (requestId: string) =>
  client.get<unknown, OAuthConsentDto>("/oauth/consent", {
    baseURL: "/",
    params: { request_id: requestId },
  });
export const decideOAuthConsent = (requestId: string, csrfToken: string, approve: boolean) =>
  client.post<unknown, { redirect_url: string }>(
    "/oauth/consent",
    { request_id: requestId, csrf_token: csrfToken, approve },
    { baseURL: "/" },
  );

export const getUsers = () => read<UserDto[]>("/users");
export const createUser = (username: string, password: string, role: string) =>
  client.post("/users", { username, password, role });
export const updateUser = (
  id: number,
  data: { username?: string; role?: string; is_active?: boolean },
) => client.put(`/users/${id}`, data);
export const deleteUser = (id: number) => client.delete(`/users/${id}`);
export const changeUserPassword = (id: number, password: string) =>
  client.put(`/users/${id}/password`, { password });
export const getLoginLogs = (params: {
  page?: number;
  size?: number;
  user_id?: number;
  success?: boolean;
}) => read<LoginLogPageDto>("/login-logs", { params });

export const getApiKeys = () => read<ApiKeyDto[]>("/api-keys");
export const createApiKey = (
  client_name: string,
  grants: Array<{ resource: string; target: string; scopes: string[] }>,
  expires_at: string,
) =>
  client.post<unknown, ApiResponse<IssuedApiKeyDto>>("/api-keys", {
    client_name,
    policy_mode: "scoped",
    grants,
    expires_at,
  });
export const revokeApiKey = (id: number) => client.post(`/api-keys/${id}/revoke`, {});
export const revealApiKey = async (id: number) =>
  (await read<{ api_key: string }>(`/api-keys/${id}/key`)).data;
export const getRootApiKey = () => read<RootKeyDto | null>("/api-keys/root");
export const rotateRootApiKey = () =>
  client.post<unknown, ApiResponse<IssuedApiKeyDto>>("/api-keys/root/rotate", {});
export const rotateClientApiKey = (id: number) =>
  client.post<unknown, ApiResponse<IssuedApiKeyDto>>(`/api-keys/${id}/rotate`, {});

export const getConfigPreview = () => read<ConfigPreviewDto>("/config/preview");
export const getConfigVersions = () => read<ConfigVersionDto[]>("/config/versions");
export const getConfigVersion = (id: number) =>
  read<ConfigVersionDetailDto>(`/config/versions/${id}`);
export const applyGatewayConfig = () => client.post("/config/apply", {});
export const rollbackGatewayConfig = (id: number) => client.post(`/config/rollback/${id}`, {});
export const getLifecycleEvents = (id: number) =>
  read<LifecycleEventDto[]>(`/lifecycle/${id}/events`);
export const runLifecycleAction = (id: number, action: "start" | "stop" | "restart" | "build") =>
  client.post(`/lifecycle/${id}/${action}`, {});

export const getMcpServices = () => read<McpServiceDto[]>("/mcp/services");
export const getMcpTools = (service_id?: number) =>
  read<McpToolDto[]>("/mcp/tools", { params: { service_id } });
export const getMcpConnectionTargets = () =>
  read<McpConnectionTargetDto[]>("/mcp/connection-targets");
export const createMcpService = (data: McpServiceRequestDto) =>
  client.post<unknown, ApiResponse<McpServiceDto>>("/mcp/services", data);
export const updateMcpService = (id: number, data: McpServiceRequestDto) =>
  client.put<unknown, ApiResponse<McpServiceDto>>(`/mcp/services/${id}`, data);
export const unregisterMcpService = (id: number) => client.delete(`/mcp/services/${id}`);
export const updateMcpToolPolicy = (
  id: number,
  policy: { required_scopes: string[]; enabled: boolean },
) => client.put(`/mcp/tools/${id}/policy`, policy);
export const getMcpCalls = (params: { offset: number; limit: number; status?: string }) =>
  read<McpCallDto[]>("/mcp/calls", { params });
export const getMcpProfiles = () => read<McpProfileDto[]>("/mcp/profiles");
export const getMcpJobs = () => read<McpJobDto[]>("/mcp/jobs");
export const setMcpSyncConfig = (
  id: number,
  config: { key_id?: number | null; interval_seconds: number },
) => client.put(`/mcp/services/${id}/sync-config`, config);
export const queueMcpSync = (id: number) => client.post(`/mcp/services/${id}/sync`, {});
export const saveMcpProfile = (id: number, body: Omit<McpProfileDto, "id" | "endpoint">) =>
  id ? client.put(`/mcp/profiles/${id}`, body) : client.post("/mcp/profiles", body);
export const deleteMcpProfile = (id: number) => client.delete(`/mcp/profiles/${id}`);

export const getSigners = () => read<SignerDto[]>("/signers");
export const createSigner = (body: SignerRequestDto) => client.post("/signers", body);
export const updateSigner = (id: number, body: SignerUpdateDto) =>
  client.put(`/signers/${id}`, body);
export const deleteSigner = (id: number) => client.delete(`/signers/${id}`);
export const getSignerClaim = (keyid: string) => read<SignerClaimDto>(`/signers/claims/${keyid}`);
export const claimSigner = (keyid: string) =>
  client.post<unknown, ApiResponse<SignerDto>>(`/signers/claims/${keyid}/claim`);
export const activateSigner = (id: number) =>
  client.post<unknown, ApiResponse<SignerDto>>(`/signers/${id}/activate`);
