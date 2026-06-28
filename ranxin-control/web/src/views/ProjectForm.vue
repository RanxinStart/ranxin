<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ArrowLeft, Save } from 'lucide-vue-next'
import api from '../api'

const router = useRouter()
const route = useRoute()
const projectId = route.params.id ? Number(route.params.id) : null
const isEdit = !!projectId

const form = ref({
  name: '',
  display_name: '',
  domain: '',
  extra_domains: '',
  entry_service: '',
  entry_port: 80,
  health_path: '/api/health',
  dependencies: '',
  compose_file_path: '',
  description: '',
  status: 'registered',
})

const saving = ref(false)
const error = ref('')

async function loadProject() {
  if (!projectId) return
  try {
    const res = await api.get(`/projects/${projectId}`) as { data: any }
    const p = res.data
    form.value = {
      ...p,
      extra_domains: Array.isArray(p.extra_domains) ? p.extra_domains.join('\n') : '',
      dependencies: Array.isArray(p.dependencies) ? p.dependencies.join('\n') : '',
    }
  } catch (e: any) {
    error.value = e.message
  }
}

async function submit() {
  saving.value = true
  error.value = ''
  try {
    const payload = {
      ...form.value,
      extra_domains: form.value.extra_domains.split('\n').map(s => s.trim()).filter(Boolean),
      dependencies: form.value.dependencies.split('\n').map(s => s.trim()).filter(Boolean),
      entry_port: Number(form.value.entry_port),
    }

    if (isEdit) {
      await api.put(`/projects/${projectId}`, payload)
    } else {
      await api.post('/projects', payload)
    }
    router.push('/projects')
  } catch (e: any) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}

onMounted(loadProject)
</script>

<template>
  <div>
    <div class="flex items-center gap-4 mb-6">
      <button class="p-2 rounded-lg hover:bg-white/5" @click="router.back()">
        <ArrowLeft class="w-5 h-5" />
      </button>
      <h2 class="text-2xl font-semibold">{{ isEdit ? '编辑项目' : '注册项目' }}</h2>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <form class="max-w-3xl bg-rx-panel border border-rx-border rounded-xl p-6 space-y-5" @submit.prevent="submit">
      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label class="block text-sm text-rx-muted mb-1">项目标识（英文）</label>
          <input v-model="form.name" required class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="ranxin-view" />
        </div>
        <div>
          <label class="block text-sm text-rx-muted mb-1">显示名称</label>
          <input v-model="form.display_name" required class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="视觉展示舱" />
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label class="block text-sm text-rx-muted mb-1">主域名</label>
          <input v-model="form.domain" required class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="ranxin.cc" />
        </div>
        <div>
          <label class="block text-sm text-rx-muted mb-1">Entry 服务名</label>
          <input v-model="form.entry_service" required class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="view-entry" />
        </div>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label class="block text-sm text-rx-muted mb-1">Entry 端口（默认 80）</label>
          <input v-model.number="form.entry_port" type="number" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" />
        </div>
        <div>
          <label class="block text-sm text-rx-muted mb-1">健康检查路径</label>
          <input v-model="form.health_path" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="/api/health" />
        </div>
      </div>

      <div>
        <label class="block text-sm text-rx-muted mb-1">额外域名（每行一个）</label>
        <textarea v-model="form.extra_domains" rows="2" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="blog.ranxin.cc" />
      </div>

      <div>
        <label class="block text-sm text-rx-muted mb-1">依赖服务（每行一个）</label>
        <textarea v-model="form.dependencies" rows="2" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="postgres-data" />
      </div>

      <div>
        <label class="block text-sm text-rx-muted mb-1">docker-compose 文件路径</label>
        <input v-model="form.compose_file_path" required class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" placeholder="ranxin-view/docker-compose.yaml" />
      </div>

      <div>
        <label class="block text-sm text-rx-muted mb-1">描述</label>
        <textarea v-model="form.description" rows="3" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary" />
      </div>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <label class="block text-sm text-rx-muted mb-1">状态</label>
          <select v-model="form.status" class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary">
            <option value="draft">草稿</option>
            <option value="registered">已注册</option>
            <option value="online">在线</option>
            <option value="offline">离线</option>
            <option value="deprecated">已弃用</option>
          </select>
        </div>
      </div>

      <div class="flex justify-end gap-3 pt-2">
        <button type="button" class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5" @click="router.back()">
          取消
        </button>
        <button type="submit" class="flex items-center gap-2 px-4 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors" :disabled="saving">
          <Save class="w-4 h-4" />
          {{ saving ? '保存中...' : '保存' }}
        </button>
      </div>
    </form>
  </div>
</template>
