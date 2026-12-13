// Local visual-review server. Fixtures never enter the production bundle.
// Run after bun run build: bun scripts/preview-fixtures.mjs

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const now = new Date().toISOString();
const user = { user_id: 1, username: "local-preview", role: "super_admin" };
const projects = [
  {
    id: 1,
    name: "example-blog",
    display_name: "示例 · 博客",
    domain: "blog.example.test",
    entry_service: "example-blog-entry",
    status: "online",
  },
  {
    id: 2,
    name: "example-memory",
    display_name: "示例 · 记忆中枢",
    domain: "memory.example.test",
    entry_service: "example-memory-entry",
    status: "offline",
  },
  {
    id: 3,
    name: "example-tools",
    display_name: "示例 · 工具",
    domain: "tools.example.test",
    entry_service: "example-tools-entry",
    status: "registered",
  },
].map((p) => ({
  ...p,
  entry_port: 80,
  health_path: "/api/health",
  compose_file_path: "/preview/compose.yaml",
  extra_domains: [],
  created_at: now,
  updated_at: now,
}));
const resources = [
  {
    name: "示例 · 博客与照片",
    resource: "https://blog.example.test/mcp/",
    scopes: ["blog:read", "blog:write", "photo:read", "photo:write"],
  },
  {
    name: "示例 · 记忆中枢",
    resource: "https://memory.example.test/mcp/",
    scopes: ["memory:read", "memory:write"],
  },
];
const grants = [
  {
    id: "preview-grant",
    client_name: "示例 MCP 客户端",
    resource: resources[0].resource,
    scope: "blog:read",
    created_at: now,
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    revoked: false,
  },
];
const service = {
  id: 1,
  project_id: 1,
  project_name: "示例 · 博客",
  name: "本地 MCP 样例",
  server_name: "preview-blog",
  endpoint: resources[0].resource,
  target: "",
  resource: resources[0].resource,
  enabled: true,
  description: "用于检查服务详情和编辑弹窗",
  protocol_status: "ok",
  authorization_status: "ok",
  sync_status: "never",
  last_synced_at: null,
  created_at: now,
  updated_at: now,
  tool_count: 0,
  sync_key_id: null,
  sync_interval_seconds: 0,
  protocol_version: null,
  sync_error: null,
};
const httpAgentCatalog = [
  ["skill", "技能库", "ranxin-skill", "search_skills", "搜索已发布技能", "read"],
  ["blog", "博客", "ranxin-view", "create_document", "创建博客文档", "write"],
  ["memory", "记忆服务", "ranxin-agent-memory", "list_memories", "列出记忆", "read"],
].map(([id, name, namespace, operation, summary, access]) => ({
  id,
  name,
  openapi_url: `https://${id}.example.test/api/agent/openapi.json`,
  namespace,
  checked_at: now,
  synced_at: now,
  error: id === "memory" ? "项目入口不可达" : null,
  version: "1.0.0",
  operations: [
    {
      id: operation,
      path: `/api/agent/${operation}`,
      summary,
      description: "本地预览的接口说明。",
      access,
      request_body: {
        content: { "application/json": { schema: { $ref: "#/components/schemas/Input" } } },
      },
      parameters: null,
      responses: { 200: { description: "执行成功" }, 401: { description: "签名无效" } },
    },
  ],
  schemas: { Input: { type: "object", properties: { query: { type: "string" } } } },
}));

const data = {
  "/api/mcp/services": [service],
  "/api/mcp/tools": [],
  "/api/mcp/jobs": [],
  "/api/mcp/profiles": [],
  "/api/mcp/calls": [],
  "/api/mcp/connection-targets": [],
  "/api/dashboard": {
    total_projects: 3,
    online_projects: 1,
    offline_projects: 1,
    registered_projects: 1,
    deprecated_projects: 0,
    pending_config_changes: 1,
    total_config_versions: 4,
    recent_audit_logs: 0,
  },
  "/api/projects": projects,
  "/api/oauth/grants": grants,
  "/api/oauth/grants/resources": resources,
  "/api/api-keys": [],
  "/api/api-keys/root": null,
  "/api/users": [{ ...user, id: 1, is_active: true, created_at: now, last_login_at: now }],
  "/api/login-logs": { items: [], total: 0, page: 1, size: 20 },
  "/api/audit": [],
  "/api/http-agent/catalog": httpAgentCatalog,
  "/api/http-agent/signer-audit": [
    {
      id: 1,
      action: "signer.activate",
      target_type: "signer",
      target_id: "preview-device",
      operator: user.username,
      success: true,
      created_at: now,
    },
  ],
  "/api/signers": [
    {
      id: 1,
      principal: "signer-6f8d49be-d89b-4a16-a5d8-2ccf76db3701@signers.ranxin.cc",
      display_name: "hermes-wb",
      public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPreviewKeyOne",
      user_id: user.user_id,
      enabled: true,
      expires_at: null,
      last_used_at: new Date(Date.now() - 12 * 60 * 1000).toISOString(),
      created_at: new Date(Date.now() - 3 * 86400000).toISOString(),
    },
    {
      id: 2,
      principal: "signer-0c39d175-021d-478f-b889-4ac12aeee88a@signers.ranxin.cc",
      display_name: "RANXIN",
      public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPreviewKeyTwo",
      user_id: user.user_id,
      enabled: true,
      expires_at: new Date(Date.now() + 21 * 86400000).toISOString(),
      last_used_at: new Date(Date.now() - 26 * 3600 * 1000).toISOString(),
      created_at: new Date(Date.now() - 9 * 86400000).toISOString(),
    },
    {
      id: 3,
      principal: "signer-7a1c2e34-5b6d-4c8e-9f01-23456789abcd@signers.ranxin.cc",
      display_name: null,
      public_key: "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPreviewKeyThree",
      user_id: user.user_id,
      enabled: false,
      expires_at: new Date(Date.now() - 2 * 86400000).toISOString(),
      last_used_at: null,
      created_at: new Date(Date.now() - 30 * 86400000).toISOString(),
    },
  ],
  "/api/discovery": [],
  "/api/config/preview": {
    content:
      "# 本地样例配置，仅用于视觉预览\nserver {\n    listen 80;\n    server_name blog.example.test;\n}",
    version_hash: "preview-version",
    changed: true,
  },
  "/api/config/versions": [],
  "/api/git/status": {
    branch: "preview",
    commit: "sample",
    remote_url: null,
    dirty: false,
    behind: 0,
  },
};
function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}
http
  .createServer(async (req, res) => {
    const pathname = new URL(req.url, "http://127.0.0.1").pathname;
    if (pathname === "/__preview/logout") {
      res.writeHead(302, {
        "Set-Cookie": "preview_signedout=1; Path=/; SameSite=Lax",
        Location: "/login",
      });
      res.end();
      return;
    }
    if (pathname === "/api/auth/me") {
      json(res, req.headers.cookie?.includes("preview_signedout=1") ? 401 : 200, {
        success: true,
        data: user,
      });
      return;
    }
    if (pathname === "/api/auth/login") {
      res.setHeader("Set-Cookie", "preview_signedout=; Max-Age=0; Path=/; SameSite=Lax");
      json(res, 200, { success: true, data: user });
      return;
    }
    if (pathname === "/api/auth/logout") {
      res.setHeader("Set-Cookie", "preview_signedout=1; Path=/; SameSite=Lax");
      json(res, 200, { success: true });
      return;
    }
    if (pathname === "/oauth/consent" && req.method === "GET") {
      json(res, 200, {
        client_name: "示例 MCP 客户端",
        client_id: "preview",
        resource: resources[0].resource,
        resource_name: resources[0].name,
        scope: "blog:read blog:write",
        redirect_uri: "https://client.example.test/callback",
        csrf_token: "preview-only",
        username: user.username,
      });
      return;
    }
    if (pathname === "/api/oauth/grants/preview-grant/revoke" && req.method === "POST") {
      grants[0].revoked = true;
      json(res, 200, { success: true });
      return;
    }
    if (pathname === "/api/http-agent/catalog" && req.method === "POST") {
      json(res, 200, { success: true, data: httpAgentCatalog });
      return;
    }
    if (pathname.startsWith("/api/") || pathname === "/oauth/consent") {
      if (req.method !== "GET") {
        json(res, 405, { error: "本地视觉预览不执行此操作" });
        return;
      }
      const value =
        data[pathname] ??
        (pathname.match(/^\/api\/projects\/\d+$/)
          ? projects.find((p) => pathname.endsWith(`/${p.id}`))
          : pathname.includes("/lifecycle")
            ? []
            : undefined);
      json(
        res,
        value === undefined ? 404 : 200,
        value === undefined
          ? { error: "此数据未包含在本地预览中" }
          : { success: true, data: value },
      );
      return;
    }
    const distRoot = path.resolve(dist);
    const file = path.resolve(distRoot, `.${pathname}`);
    const insideDist = file === distRoot || file.startsWith(distRoot + path.sep);
    if (!insideDist) {
      res.writeHead(403);
      res.end();
      return;
    }
    const target =
      fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(distRoot, "index.html");
    const ext = path.extname(target);
    res.setHeader(
      "Content-Type",
      { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".css": "text/css" }[
        ext
      ] ?? "application/octet-stream",
    );
    if (ext === ".html") {
      res.end(
        fs
          .readFileSync(target, "utf8")
          .replace(
            "</body>",
            '<div style="position:fixed;bottom:10px;right:16px;z-index:1000;background:#225d74;color:white;padding:6px 12px;border-radius:6px;font:11px system-ui">本地视觉预览 · 示例数据</div></body>',
          ),
      );
    } else fs.createReadStream(target).pipe(res);
  })
  .listen(4179, "127.0.0.1", () => console.log("Fixture preview: http://127.0.0.1:4179"));
