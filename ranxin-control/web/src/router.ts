import { createRouter, createWebHistory } from 'vue-router'
import Dashboard from './views/Dashboard.vue'
import ProjectList from './views/ProjectList.vue'
import ProjectForm from './views/ProjectForm.vue'
import ConfigCenter from './views/ConfigCenter.vue'
import Lifecycle from './views/Lifecycle.vue'
import Discovery from './views/Discovery.vue'
import AuditLogs from './views/AuditLogs.vue'
import Git from './views/Git.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/dashboard' },
    { path: '/dashboard', component: Dashboard },
    { path: '/projects', component: ProjectList },
    { path: '/projects/new', component: ProjectForm },
    { path: '/projects/:id/edit', component: ProjectForm, props: true },
    { path: '/config', component: ConfigCenter },
    { path: '/lifecycle', component: Lifecycle },
    { path: '/discovery', component: Discovery },
    { path: '/audit', component: AuditLogs },
    { path: '/git', component: Git },
  ],
})

export default router
