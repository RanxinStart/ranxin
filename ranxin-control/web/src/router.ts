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

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/login', component: Login, meta: { public: true } },
    { path: '/dashboard', component: Dashboard },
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
    { path: '/api-keys', component: ApiKeys, meta: { requireSuperAdmin: true } },
  ],
})

router.beforeEach(async (to, _from, next) => {
  const isPublic = to.meta?.public === true
  if (isPublic) {
    if (to.path === '/login' && (await checkAuth())) {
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

  return next('/login')
})

export default router
