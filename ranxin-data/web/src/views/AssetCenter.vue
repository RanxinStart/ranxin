<template>
  <div class="p-6 animate-fadeInUp">
    <!-- 页头 -->
    <div class="flex items-start justify-between mb-5">
      <div>
        <h2
          class="text-xl cyber-heading-prefix"
          :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
        >资产中心</h2>
        <p
          class="text-xs mt-2"
          :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }"
        >
          // 多项目数据库资产管理。登记后可在 SQL 终端 / 导出 / 导入中选择资产。
        </p>
      </div>
      <div class="flex gap-2">
        <button @click="loadAssets" class="cyber-btn cyber-btn-ghost">↻ 刷新</button>
        <button @click="openCreate" class="cyber-btn cyber-btn-primary">+ 登记资产</button>
      </div>
    </div>

    <!-- 资产列表 -->
    <div class="cyber-card cyber-corners overflow-hidden">
      <div
        v-if="loading"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <span :style="{ color: 'var(--accent-cyan)' }">❯</span> LOADING ASSETS...
      </div>
      <div
        v-else-if="assets.length === 0"
        class="py-16 text-center text-sm"
        :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
      >
        <div :style="{ color: 'var(--accent-magenta)', fontSize: '28px' }">∅</div>
        <p class="mt-2">// 暂无资产，点击「登记资产」开始</p>
      </div>
      <table v-else class="cyber-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>项目</th>
            <th>数据库</th>
            <th>主机</th>
            <th>账号</th>
            <th>类型</th>
            <th>描述</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in assets" :key="a.id">
            <td
              class="text-xs"
              :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
            >{{ a.id }}</td>
            <td :style="{ color: 'var(--text-primary)', fontWeight: 600 }">{{ a.project_name }}</td>
            <td :style="{ fontFamily: 'var(--font-code)', color: 'var(--accent-cyan)' }">{{ a.db_schema }}</td>
            <td class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-secondary)' }">
              {{ a.db_host }}:{{ a.db_port }}
            </td>
            <td class="text-xs" :style="{ fontFamily: 'var(--font-code)', color: 'var(--text-muted)' }">{{ a.db_user }}</td>
            <td>
              <span class="cyber-tag cyber-tag-muted">{{ a.db_kind }}</span>
            </td>
            <td class="text-xs" :style="{ color: 'var(--text-muted)' }">{{ a.description || '-' }}</td>
            <td>
              <div class="flex gap-2">
                <RouterLink
                  :to="`/asset-center/${a.id}`"
                  class="text-xs hover:underline"
                  :style="{ fontFamily: 'var(--font-code)', color: 'var(--accent-cyan)' }"
                >查看 →</RouterLink>
                <button
                  @click="deleteAsset(a)"
                  class="text-xs hover:underline"
                  :style="{ fontFamily: 'var(--font-code)', color: 'var(--accent-magenta)' }"
                >删除</button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 登记资产弹窗 -->
    <div v-if="showCreate" class="cyber-overlay" @click.self="closeCreate">
      <div class="cyber-modal animate-fadeInUp">
        <!-- 弹窗头 -->
        <div
          class="px-5 py-4 flex items-center justify-between"
          :style="{ borderBottom: '1px solid var(--border-accent)', background: 'var(--bg-elevated)' }"
        >
          <div>
            <h3
              class="text-base cyber-heading-prefix"
              :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '1.5px' }"
            >登记数据库资产</h3>
            <p class="text-[11px] mt-1" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
              密码将使用 AES-256-GCM 加密存储，密钥由服务端 .env 注入。
            </p>
          </div>
          <button
            @click="closeCreate"
            class="text-xl leading-none"
            :style="{ color: 'var(--text-muted)' }"
          >×</button>
        </div>

        <!-- 表单 -->
        <div class="px-5 py-4 overflow-y-auto flex-1 space-y-3">
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">项目名 *</label>
              <input v-model="form.project_name" type="text" placeholder="例如：效率工具" class="cyber-input" />
            </div>
            <div>
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">数据库类型</label>
              <select v-model="form.db_kind" class="cyber-input">
                <option value="postgres">postgres</option>
                <option value="mysql" disabled>mysql (未实现)</option>
              </select>
            </div>
          </div>

          <div class="grid grid-cols-3 gap-3">
            <div class="col-span-2">
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">主机 (容器名/IP) *</label>
              <input v-model="form.db_host" type="text" placeholder="例如：postgres-data" class="cyber-input" />
            </div>
            <div>
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">端口 *</label>
              <input v-model.number="form.db_port" type="number" placeholder="5432" class="cyber-input" />
            </div>
          </div>

          <div>
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">数据库名 *</label>
            <input v-model="form.db_schema" type="text" placeholder="例如：db_ranxin_tools" class="cyber-input" />
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">账号 *</label>
              <input v-model="form.db_user" type="text" placeholder="例如：tools_app" class="cyber-input" />
            </div>
            <div>
              <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">密码 *</label>
              <input v-model="form.db_password" type="password" placeholder="明文输入，服务端加密存储" class="cyber-input" />
            </div>
          </div>

          <div>
            <label class="block text-xs mb-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">描述（可选）</label>
            <input v-model="form.description" type="text" placeholder="例如：tools 业务库 DML 账号" class="cyber-input" />
          </div>

          <!-- 快速填充 -->
          <div
            class="rounded p-2.5"
            :style="{ background: 'var(--bg-elevated)', border: '1px dashed var(--border)' }"
          >
            <div class="text-[11px] mb-2" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
              // 快速填充（已部署的业务库）
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="preset in presets"
                :key="preset.db_schema"
                @click="applyPreset(preset)"
                class="text-[11px] px-2 py-1 rounded transition-all"
                :style="{
                  background: 'transparent',
                  border: '1px solid var(--border)',
                  color: 'var(--text-secondary)',
                  fontFamily: 'var(--font-code)',
                }"
                @mouseover="($event.target as HTMLElement).style.borderColor = 'var(--accent-cyan)'; ($event.target as HTMLElement).style.color = 'var(--accent-cyan)'"
                @mouseleave="($event.target as HTMLElement).style.borderColor = 'var(--border)'; ($event.target as HTMLElement).style.color = 'var(--text-secondary)'"
              >
                {{ preset.project_name }} / {{ preset.db_schema }}
              </button>
            </div>
          </div>

          <div
            v-if="formError"
            class="text-xs px-3 py-2 rounded"
            :style="{
              color: 'var(--accent-magenta)',
              background: 'rgba(255, 45, 123, 0.08)',
              border: '1px solid rgba(255, 45, 123, 0.4)',
              fontFamily: 'var(--font-code)',
            }"
          >
            ⚠ {{ formError }}
          </div>
        </div>

        <!-- 弹窗底 -->
        <div
          class="px-5 py-3 flex justify-end gap-2"
          :style="{ borderTop: '1px solid var(--border-accent)', background: 'var(--bg-elevated)' }"
        >
          <button @click="closeCreate" class="cyber-btn cyber-btn-ghost">取消</button>
          <button @click="submitCreate" :disabled="submitting" class="cyber-btn cyber-btn-primary">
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
