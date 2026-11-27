export const pages: Record<string, { title: string; group: string; description: string }> = {
  "/dashboard": {
    title: "仪表盘",
    group: "工作空间",
    description: "从项目状态到配置变更，掌握控制面的当前情况。",
  },
  "/projects": {
    title: "项目管理",
    group: "工作空间",
    description: "管理项目、域名与 Entry 入口，保持服务边界清晰。",
  },
  "/projects/new": {
    title: "注册项目",
    group: "工作空间",
    description: "登记项目入口及健康检查信息。",
  },
  "/config": {
    title: "配置中心",
    group: "运行管理",
    description: "比较配置版本，检查变更，再应用到 Gateway。",
  },
  "/lifecycle": {
    title: "生命周期",
    group: "运行管理",
    description: "查看项目运行状态、执行操作并追踪处理结果。",
  },
  "/discovery": {
    title: "服务发现",
    group: "运行管理",
    description: "发现已有服务，并核对它们与注册项目的对应关系。",
  },
  "/mcp": {
    title: "MCP 中心",
    group: "运行管理",
    description: "登记 MCP 服务、查阅工具目录，并集中管理客户端访问凭证。",
  },
  "/system-credentials": {
    title: "服务凭证维护",
    group: "访问与治理",
    description: "维护内部服务身份；轮换前确认调用方配置与恢复流程。",
  },
  "/signers": {
    title: "签名者",
    group: "访问与治理",
    description: "登记本机 SSH 公钥，控制 ranxin-skill 与 ranxin-view Agent 接口的调用身份。",
  },
  "/files": {
    title: "文件中心",
    group: "运行管理",
    description: "查看最近 100 个文件的项目归属、大小和完整性摘要。",
  },
  "/git": {
    title: "分支管理",
    group: "运行管理",
    description: "检查仓库状态与当前分支，按需同步代码。",
  },
  "/audit": {
    title: "审计日志",
    group: "访问与治理",
    description: "沿操作、对象和时间查看控制面的变更记录。",
  },
  "/users": {
    title: "用户管理",
    group: "访问与治理",
    description: "管理统一账号、角色与账号状态。",
  },
  "/api-keys": {
    title: "API Key 管理",
    group: "访问与治理",
    description: "管理客户端密钥，查看使用记录与 MCP 接入方式。",
  },
  "/oauth": {
    title: "MCP 授权",
    group: "访问与治理",
    description: "查看 MCP 资源和你授予客户端的访问权限，随时撤销授权。",
  },
  "/login-logs": {
    title: "登录日志",
    group: "访问与治理",
    description: "核对登录结果、账号与来源，定位异常访问。",
  },
};
export function pageFor(path: string) {
  if (/^\/projects\/[^/]+\/edit$/.test(path))
    return { title: "编辑项目", group: "工作空间", description: "更新项目入口与健康检查设置。" };
  return pages[path] ?? { title: "控制台", group: "Ranxin", description: "" };
}
