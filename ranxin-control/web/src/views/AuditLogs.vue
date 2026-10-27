<script setup lang="ts">
import PageHeading from '../components/PageHeading.vue'
import { onMounted, ref } from 'vue'
import { ClipboardList, CheckCircle2, XCircle } from 'lucide-vue-next'
import api from '../api'

interface AuditLog {
  id: number
  action: string
  target_type: string
  target_id: string
  before_state: any
  after_state: any
  operator: string | null
  ip_address: string | null
  success: boolean
  error_message: string | null
  created_at: string
}

const logs = ref<AuditLog[]>([])
const loading = ref(false)
const error = ref('')

async function loadLogs() {
  loading.value = true
  error.value = ''
  try {
    const res = await api.get('/audit') as { data: AuditLog[] }
    logs.value = res.data
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

function actionLabel(action: string) {
  const map: Record<string, string> = {
    create_project: '注册项目',
    update_project: '更新项目',
    unregister_project: '注销项目',
    update_project_status: '变更状态',
    generate_config: '生成配置',
    apply_config: '应用配置',
    rollback_config: '回滚配置',
    lifecycle_start: '启动',
    lifecycle_stop: '停止',
    lifecycle_restart: '重启',
    lifecycle_build: '构建',
    lifecycle_health_check: '健康检查',
    git_pull: '拉取代码',
    import_discovered_services: '自动导入',
  }
  return map[action] || action
}

onMounted(loadLogs)
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <PageHeading />
      <button
        class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
        @click="loadLogs"
      >
        <ClipboardList class="w-4 h-4" />
        刷新
      </button>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">时间</th>
            <th class="px-4 py-3 font-medium">操作</th>
            <th class="px-4 py-3 font-medium">目标</th>
            <th class="px-4 py-3 font-medium">操作者</th>
            <th class="px-4 py-3 font-medium">来源 IP</th>
            <th class="px-4 py-3 font-medium">结果</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="log in logs" :key="log.id" class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50">
            <td class="px-4 py-3 text-rx-muted">
              {{ new Date(log.created_at).toLocaleString() }}
            </td>
            <td class="px-4 py-3">
              <span class="px-2 py-0.5 rounded bg-rx-primary/10 text-rx-primary text-xs">
                {{ actionLabel(log.action) }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span class="text-rx-muted">{{ log.target_type }}</span>
              <span class="font-mono text-xs ml-1">{{ log.target_id }}</span>
            </td>
            <td class="px-4 py-3">{{ log.operator || '-' }}</td>
            <td class="px-4 py-3 font-mono text-xs text-rx-muted">{{ log.ip_address || '-' }}</td>
            <td class="px-4 py-3">
              <span v-if="log.success" class="flex items-center gap-1 text-rx-success text-xs">
                <CheckCircle2 class="w-3.5 h-3.5" />
                成功
              </span>
              <span v-else class="flex items-center gap-1 text-rx-danger text-xs" :title="log.error_message || ''">
                <XCircle class="w-3.5 h-3.5" />
                失败
              </span>
            </td>
          </tr>
          <tr v-if="logs.length === 0 && !loading">
            <td colspan="6" class="px-4 py-8 text-center text-rx-muted">
              暂无审计日志
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
