import { createRouter, createWebHistory, RouteLocationNormalized, NavigationGuardNext } from 'vue-router'
import LoginView from '@/views/LoginView.vue'
import OverviewView from '@/views/OverviewView.vue'
import MemoriesView from '@/views/MemoriesView.vue'
import ProjectKnowledgeView from '@/views/ProjectKnowledgeView.vue'
import StatusView from '@/views/StatusView.vue'
import SettingsView from '@/views/SettingsView.vue'
import GuideView from '@/views/GuideView.vue'
import { isAuthenticated } from '@/utils/auth'

const routes = [
  { path: '/', redirect: '/overview' },
  { path: '/login', name: 'login', component: LoginView },
  { path: '/overview', name: 'overview', component: OverviewView, meta: { requiresAuth: true } },
  { path: '/memories', name: 'memories', component: MemoriesView, meta: { requiresAuth: true } },
  { path: '/project-knowledge', name: 'project-knowledge', component: ProjectKnowledgeView, meta: { requiresAuth: true } },
  { path: '/status', name: 'status', component: StatusView, meta: { requiresAuth: true } },
  { path: '/settings', name: 'settings', component: SettingsView, meta: { requiresAuth: true } },
  { path: '/guide', name: 'guide', component: GuideView, meta: { requiresAuth: true } },
]

const router = createRouter({
  history: createWebHistory('/'),
  routes,
})

router.beforeEach((to: RouteLocationNormalized, from: RouteLocationNormalized, next: NavigationGuardNext) => {
  const isLoggedIn = isAuthenticated()
  if (to.meta.requiresAuth && !isLoggedIn) {
    next('/login')
  } else if (to.path === '/login' && isLoggedIn) {
    next('/overview')
  } else {
    next()
  }
})

export default router
