import { createRouter, createWebHistory } from 'vue-router'
import { checkAuth } from './auth'
import AppLayout from '@/layout/AppLayout.vue'
import Login from '@/views/Login.vue'

const routes = [
  {
    path: '/login',
    name: 'login',
    component: Login,
    meta: { public: true },
  },
  {
    path: '/',
    name: 'layout',
    component: AppLayout,
    redirect: '/asset-center',
    meta: { public: false },
    children: [
      {
        path: 'asset-center',
        name: 'assets',
        component: () => import('@/views/AssetCenter.vue'),
        meta: { title: '资产中心' },
      },
      {
        path: 'asset-center/:id',
        name: 'asset-detail',
        component: () => import('@/views/AssetDetail.vue'),
        meta: { title: '资产详情' },
      },
      {
        path: 'query',
        name: 'query',
        component: () => import('@/views/SqlConsole.vue'),
        meta: { title: 'SQL 终端' },
      },
      {
        path: 'exports',
        name: 'exports',
        component: () => import('@/views/ExportCenter.vue'),
        meta: { title: '导出中心' },
      },
      {
        path: 'imports',
        name: 'imports',
        component: () => import('@/views/ImportCenter.vue'),
        meta: { title: '导入中心' },
      },
      {
        path: 'audits',
        name: 'audits',
        component: () => import('@/views/AuditLogs.vue'),
        meta: { title: '审计日志' },
      },
    ],
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to, _from, next) => {
  const isPublic = to.meta?.public === true

  if (isPublic) {
    if (to.path === '/login' && (await checkAuth())) {
      return next('/')
    }
    return next()
  }

  if (await checkAuth()) {
    return next()
  }

  return next('/login')
})
