<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Activity, CheckCircle, Folder, AlertTriangle } from 'lucide-vue-next'
import api from '../api'

interface DashboardStats {
  total_projects: number
  online_projects: number
  offline_projects: number
  registered_projects: number
  deprecated_projects: number
  pending_config_changes: number
  total_config_versions: number
  recent_audit_logs: number
}

const stats = ref<DashboardStats | null>(null)
const loading = ref(false)
const error = ref('')

async function loadStats() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get('/dashboard') as { data: DashboardStats }
    stats.value = res.data
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

onMounted(loadStats)
</script>

<template>
  <div>
    <h2 class="text-2xl font-semibold mb-6">仪表盘</h2>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-sm text-rx-muted">项目总数</p>
            <p class="text-3xl font-bold mt-1">{{ stats?.total_projects ?? '-' }}</p>
          </div>
          <Folder class="w-8 h-8 text-rx-primary" />
        </div>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-sm text-rx-muted">在线项目</p>
            <p class="text-3xl font-bold mt-1 text-rx-success">{{ stats?.online_projects ?? '-' }}</p>
          </div>
          <CheckCircle class="w-8 h-8 text-rx-success" />
        </div>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-sm text-rx-muted">离线项目</p>
            <p class="text-3xl font-bold mt-1 text-rx-warning">{{ stats?.offline_projects ?? '-' }}</p>
          </div>
          <AlertTriangle class="w-8 h-8 text-rx-warning" />
        </div>
      </div>

      <div class="bg-rx-panel border border-rx-border rounded-xl p-5">
        <div class="flex items-center justify-between">
          <div>
            <p class="text-sm text-rx-muted">待发布配置</p>
            <p class="text-3xl font-bold mt-1">{{ stats?.pending_config_changes ?? '-' }}</p>
          </div>
          <Activity class="w-8 h-8 text-rx-primary" />
        </div>
      </div>
    </div>

    <div class="mt-6 bg-rx-panel border border-rx-border rounded-xl p-5">
      <h3 class="text-lg font-medium mb-3">系统状态</h3>
      <p class="text-rx-muted text-sm">
        当前 Control App 正在运行。你可以通过左侧菜单管理项目注册、Gateway 配置与生命周期。
      </p>
    </div>
  </div>
</template>
