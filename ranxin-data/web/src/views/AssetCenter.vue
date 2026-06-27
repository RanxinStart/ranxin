<template>
  <div class="p-6">
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2 class="text-xl font-semibold">资产中心</h2>
        <p class="text-gray-600 text-sm mt-1">
          多项目数据库资产管理。登记后可在 SQL 终端 / 导出 / 导入中选择资产。
        </p>
      </div>
      <div class="flex gap-2">
        <button
          @click="loadAssets"
          class="px-3 py-1.5 border border-gray-300 rounded text-sm hover:bg-gray-50"
        >
          刷新
        </button>
        <button
          @click="openCreate"
          class="px-3 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700"
        >
          + 登记资产
        </button>
      </div>
    </div>

    <!-- 资产列表 -->
    <div class="bg-white rounded-lg shadow overflow-hidden">
      <div v-if="loading" class="py-12 text-center text-gray-400">加载中...</div>
      <div v-else-if="assets.length === 0" class="py-12 text-center text-gray-400">
        暂无资产，点击「登记资产」开始
      </div>
      <table v-else class="w-full text-sm">
        <thead class="bg-gray-50 text-gray-600">
          <tr>
            <th class="text-left p-3">ID</th>
            <th class="text-left p-3">项目</th>
            <th class="text-left p-3">数据库</th>
            <th class="text-left p-3">主机</th>
            <th class="text-left p-3">账号</th>
            <th class="text-left p-3">类型</th>
            <th class="text-left p-3">描述</th>
            <th class="text-left p-3">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in assets" :key="a.id" class="border-t hover:bg-gray-50">
            <td class="p-3 text-gray-400">{{ a.id }}</td>
            <td class="p-3 font-medium">{{ a.project_name }}</td>
            <td class="p-3 font-mono">{{ a.db_schema }}</td>
            <td class="p-3 font-mono text-xs">{{ a.db_host }}:{{ a.db_port }}</td>
            <td class="p-3 font-mono text-xs text-gray-500">{{ a.db_user }}</td>
            <td class="p-3">
              <span class="px-1.5 py-0.5 rounded text-xs bg-gray-100 text-gray-600">
                {{ a.db_kind }}
              </span>
            </td>
            <td class="p-3 text-gray-500 text-xs">{{ a.description || '-' }}</td>
            <td class="p-3 flex gap-2">
              <RouterLink :to="`/asset-center/${a.id}`" class="text-blue-600 hover:underline text-sm">
                查看
              </RouterLink>
              <button
                @click="deleteAsset(a)"
                class="text-red-600 hover:underline text-sm"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 登记资产弹窗 -->
    <div v-if="showCreate" class="fixed inset-0 bg-black/40 flex items-center justify-center z-50" @click.self="closeCreate">
      <div class="bg-white rounded-lg shadow-xl w-full max-w-lg mx-4">
        <div class="px-5 py-4 border-b">
          <h3 class="font-semibold">登记数据库资产</h3>
          <p class="text-xs text-gray-500 mt-1">密码将使用 AES-256-GCM 加密存储，密钥由服务端 .env 注入。</p>
        </div>
        <div class="px-5 py-4 space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-sm text-gray-600 mb-1">项目名 *</label>
              <input
                v-model="form.project_name"
                type="text"
                placeholder="例如：效率工具"
                class="w-full px-3 py-2 border rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">数据库类型</label>
              <select v-model="form.db_kind" class="w-full px-3 py-2 border rounded text-sm bg-white">
                <option value="postgres">postgres</option>
                <option value="mysql" disabled>mysql (未实现)</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div class="col-span-2">
              <label class="block text-sm text-gray-600 mb-1">主机 (容器名/IP) *</label>
              <input
                v-model="form.db_host"
                type="text"
                placeholder="例如：postgres-data"
                class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">端口 *</label>
              <input
                v-model.number="form.db_port"
                type="number"
                placeholder="5432"
                class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm text-gray-600 mb-1">数据库名 *</label>
            <input
              v-model="form.db_schema"
              type="text"
              placeholder="例如：db_ranxin_tools"
              class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-sm text-gray-600 mb-1">账号 *</label>
              <input
                v-model="form.db_user"
                type="text"
                placeholder="例如：tools_app"
                class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label class="block text-sm text-gray-600 mb-1">密码 *</label>
              <input
                v-model="form.db_password"
                type="password"
                placeholder="明文输入，服务端加密存储"
                class="w-full px-3 py-2 border rounded text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-sm text-gray-600 mb-1">描述（可选）</label>
            <input
              v-model="form.description"
              type="text"
              placeholder="例如：tools 业务库 DML 账号"
              class="w-full px-3 py-2 border rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <!-- 快速填充按钮 -->
          <div class="bg-gray-50 rounded p-2">
            <div class="text-xs text-gray-500 mb-1.5">快速填充（已部署的业务库）：</div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in presets"
                :key="preset.db_schema"
                @click="applyPreset(preset)"
                class="px-2 py-1 text-xs border rounded hover:bg-blue-50 hover:border-blue-300"
              >
                {{ preset.project_name }} / {{ preset.db_schema }}
              </button>
            </div>
          </div>

          <div v-if="formError" class="text-red-600 text-sm bg-red-50 px-3 py-2 rounded">
            {{ formError }}
          </div>
        </div>
        <div class="px-5 py-3 border-t flex justify-end gap-2 bg-gray-50">
          <button @click="closeCreate" class="px-4 py-1.5 text-sm hover:bg-gray-100 rounded">
            取消
          </button>
          <button
            @click="submitCreate"
            :disabled="submitting"
            class="px-4 py-1.5 bg-blue-600 text-white rounded text-sm hover:bg-blue-700 disabled:opacity-50"
          >
            {{ submitting ? '提交中...' : '登记' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { assetApi } from '@/api'

const assets = ref<any[]>([])
const loading = ref(false)
const showCreate = ref(false)
const submitting = ref(false)
const formError = ref('')

const form = reactive({
  project_name: '',
  db_host: 'postgres-data',
  db_port: 5432,
  db_schema: '',
  db_user: '',
  db_password: '',
  db_kind: 'postgres',
  description: '',
})

// 已部署的业务库预设（不含密码，密码需用户手动填）
const presets = [
  { project_name: '效率工具', db_schema: 'db_ranxin_tools', db_user: 'tools_app' },
  { project_name: '记忆中枢', db_schema: 'db_ranxin_memory', db_user: 'memory_app' },
  { project_name: '公共库', db_schema: 'db_ranxin_common', db_user: 'db_admin_app' },
  { project_name: 'DB-Admin', db_schema: 'db_admin', db_user: 'db_admin_app' },
]

function applyPreset(p: { project_name: string; db_schema: string; db_user: string }) {
  form.project_name = p.project_name
  form.db_schema = p.db_schema
  form.db_user = p.db_user
}

async function loadAssets() {
  loading.value = true
  try {
    const res = await assetApi.list()
    assets.value = res.data
  } catch (e) {
    console.error('load assets failed', e)
  } finally {
    loading.value = false
  }
}

function openCreate() {
  Object.assign(form, {
    project_name: '',
    db_host: 'postgres-data',
    db_port: 5432,
    db_schema: '',
    db_user: '',
    db_password: '',
    db_kind: 'postgres',
    description: '',
  })
  formError.value = ''
  showCreate.value = true
}

function closeCreate() {
  showCreate.value = false
}

function validate(): string {
  if (!form.project_name.trim()) return '请填写项目名'
  if (!form.db_host.trim()) return '请填写主机'
  if (!form.db_port || form.db_port <= 0) return '请填写有效端口'
  if (!form.db_schema.trim()) return '请填写数据库名'
  if (!form.db_user.trim()) return '请填写账号'
  if (!form.db_password) return '请填写密码'
  return ''
}

async function submitCreate() {
  const err = validate()
  if (err) {
    formError.value = err
    return
  }
  submitting.value = true
  formError.value = ''
  try {
    await assetApi.create({
      project_name: form.project_name.trim(),
      db_host: form.db_host.trim(),
      db_port: form.db_port,
      db_schema: form.db_schema.trim(),
      db_user: form.db_user.trim(),
      db_password: form.db_password,
      db_kind: form.db_kind,
      description: form.description.trim() || null,
    })
    closeCreate()
    await loadAssets()
  } catch (e: any) {
    formError.value = e?.response?.data?.detail || e?.message || '登记失败'
  } finally {
    submitting.value = false
  }
}

async function deleteAsset(a: any) {
  if (!confirm(`确认删除资产「${a.project_name} / ${a.db_schema}」？此操作不会影响数据库本身，仅删除 DB-Admin 的登记记录。`)) {
    return
  }
  try {
    await assetApi.delete(a.id)
    await loadAssets()
  } catch (e: any) {
    alert(e?.response?.data?.detail || e?.message || '删除失败')
  }
}

onMounted(() => {
  loadAssets()
})
</script>
