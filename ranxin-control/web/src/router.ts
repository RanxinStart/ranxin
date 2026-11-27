import { createRouter, createWebHistory } from "vue-router";
import ApiKeys from "@/views/ApiKeys.vue";
import AuditLogs from "@/views/AuditLogs.vue";
import ConfigCenter from "@/views/ConfigCenter.vue";
import ControlDashboard from "@/views/ControlDashboard.vue";
import ControlLogin from "@/views/ControlLogin.vue";
import FileCenter from "@/views/FileCenter.vue";
import GitRepository from "@/views/GitRepository.vue";
import LoginLogs from "@/views/LoginLogs.vue";
import McpCenter from "@/views/McpCenter.vue";
import OAuthCenter from "@/views/OAuthCenter.vue";
import OAuthConsent from "@/views/OAuthConsent.vue";
import ProjectForm from "@/views/ProjectForm.vue";
import ProjectLifecycle from "@/views/ProjectLifecycle.vue";
import ProjectList from "@/views/ProjectList.vue";
import ServiceDiscovery from "@/views/ServiceDiscovery.vue";
import SignerClaim from "@/views/SignerClaim.vue";
import Signers from "@/views/Signers.vue";
import UserManagement from "@/views/UserManagement.vue";
import { checkAuth, currentUser } from "./auth";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/dashboard" },
    { path: "/login", component: ControlLogin, meta: { public: true } },
    { path: "/dashboard", component: ControlDashboard },
    { path: "/oauth", component: OAuthCenter },
    { path: "/oauth/approve", component: OAuthConsent },
    { path: "/projects", component: ProjectList },
    { path: "/projects/new", component: ProjectForm },
    { path: "/projects/:id/edit", component: ProjectForm, props: true },
    { path: "/config", component: ConfigCenter, meta: { requireSuperAdmin: true } },
    { path: "/lifecycle", component: ProjectLifecycle },
    { path: "/discovery", component: ServiceDiscovery },
    { path: "/audit", component: AuditLogs },
    { path: "/files", component: FileCenter, meta: { requireSuperAdmin: true } },
    { path: "/git", component: GitRepository },
    { path: "/users", component: UserManagement, meta: { requireSuperAdmin: true } },
    { path: "/login-logs", component: LoginLogs, meta: { requireSuperAdmin: true } },
    { path: "/mcp", component: McpCenter },
    { path: "/api-keys", redirect: "/mcp?tab=credentials&credential=keys" },
    { path: "/system-credentials", component: ApiKeys, meta: { requireSuperAdmin: true } },
    { path: "/signers/claim", component: SignerClaim },
    {
      path: "/signers",
      component: Signers,
      meta: { requireSuperAdmin: true },
    },
  ],
});

router.beforeEach(async (to, _from, next) => {
  const isPublic = to.meta?.public === true;
  if (isPublic) {
    if (to.path === "/login" && to.query.reauth !== "1" && (await checkAuth())) {
      const destination = typeof to.query.next === "string" ? to.query.next : "";
      if (
        destination.startsWith("/oauth/authorize?") ||
        destination.startsWith("/oauth/approve?")
      ) {
        window.location.assign(destination);
        return;
      }
      return next("/dashboard");
    }
    return next();
  }

  if (await checkAuth()) {
    // 检查 super_admin 权限
    if (to.meta?.requireSuperAdmin === true && currentUser.value?.role !== "super_admin") {
      return next("/dashboard");
    }
    return next();
  }

  return next({ path: "/login", query: { next: to.fullPath } });
});

export default router;
