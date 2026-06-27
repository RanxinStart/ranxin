import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'layout',
    component: () => import('@/layout/AppLayout.vue'),
    redirect: '/asset-center',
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
