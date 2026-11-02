import { createRouter, createWebHistory } from 'vue-router'
import { checkAuth, currentUser } from './auth'
import Dashboard from './views/Dashboard.vue'
import ProjectList from './views/ProjectList.vue'
import ProjectForm from './views/ProjectForm.vue'
import ConfigCenter from './views/ConfigCenter.vue'
import Lifecycle from './views/Lifecycle.vue'
import Discovery from './views/Discovery.vue'
import AuditLogs from './views/AuditLogs.vue'
import Git from './views/Git.vue'
import Login from './views/Login.vue'
import UserManagement from './views/UserManagement.vue'
import LoginLogs from './views/LoginLogs.vue'
import ApiKeys from './views/ApiKeys.vue'
import McpCenter from './views/McpCenter.vue'
import OAuth from './views/OAuth.vue'
import OAuthConsent from './views/OAuthConsent.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/login', component: Login, meta: { public: true } },
    { path: '/dashboard', component: Dashboard },
    { path: '/oauth', component: OAuth },
    { path: '/oauth/approve', component: OAuthConsent },
    { path: '/projects', component: ProjectList },
    { path: '/projects/new', component: ProjectForm },
    { path: '/projects/:id/edit', component: ProjectForm, props: true },
    { path: '/config', component: ConfigCenter, meta: { requireSuperAdmin: true } },
    { path: '/lifecycle', component: Lifecycle },
    { path: '/discovery', component: Discovery },
    { path: '/audit', component: AuditLogs },
    { path: '/git', component: Git },
    { path: '/users', component: UserManagement, meta: { requireSuperAdmin: true } },
    { path: '/login-logs', component: LoginLogs, meta: { requireSuperAdmin: true } },
    { path: '/mcp', component: McpCenter },
    { path: '/api-keys', redirect: '/mcp?tab=credentials&credential=keys' },
    { path: '/system-credentials', component: ApiKeys, meta: { requireSuperAdmin: true } },
  ],
})

router.beforeEach(async (to, _from, next) => {
  const isPublic = to.meta?.public === true
  if (isPublic) {
    if (to.path === '/login' && to.query.reauth !== '1' && (await checkAuth())) {
      const destination = typeof to.query.next === 'string' ? to.query.next : ''
      if (destination.startsWith('/oauth/authorize?') || destination.startsWith('/oauth/approve?')) { window.location.assign(destination); return }
      return next('/dashboard')
    }
    return next()
  }

  if (await checkAuth()) {
    // 检查 super_admin 权限
    if (to.meta?.requireSuperAdmin === true && currentUser.value?.role !== 'super_admin') {
      return next('/dashboard')
    }
    return next()
  }

  return next({ path: '/login', query: to.path === '/oauth/approve' ? { next: to.fullPath } : {} })
})

export default router
