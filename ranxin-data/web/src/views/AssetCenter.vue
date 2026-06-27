<template>
  <div class="p-6 animate-fadeInUp">
    <!-- 顶部 KPI 仪表盘 -->
    <div class="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
      <div
        v-for="kpi in kpiList"
        :key="kpi.label"
        class="cyber-card cyber-corners p-4 relative overflow-hidden"
      >
        <div
          class="text-[10px] mb-1"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
        >{{ kpi.label }}</div>
        <div
          class="text-2xl"
          :style="{ color: kpi.color, fontFamily: 'var(--font-code)', fontWeight: 700, textShadow: `0 0 12px ${kpi.glow}` }"
        >
          {{ kpi.loading ? '...' : kpi.value }}
        </div>
        <div
          class="text-[10px] mt-1"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
        >{{ kpi.hint }}</div>
        <!-- 装饰条 -->
        <div
          class="absolute bottom-0 left-0 h-[2px]"
          :style="{ width: '100%', background: `linear-gradient(90deg, transparent, ${kpi.color}, transparent)` }"
        ></div>
      </div>
    </div>

    <!-- 页头 -->
    <div class="flex items-center justify-between mb-4">
      <div>
        <h2
          class="text-xl cyber-heading-prefix"
          :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '2px' }"
        >资产矩阵</h2>
        <p class="text-xs mt-1" :style="{ color: 'var(--text-secondary)', fontFamily: 'var(--font-code)' }">
          // {{ assets.length }} ASSETS · 点击卡片进入资产详情
        </p>
      </div>
      <div class="flex gap-2">
        <button @click="loadAssets" class="cyber-btn cyber-btn-ghost" :disabled="loading">
          <span :class="loading ? 'animate-spin inline-block' : ''">↻</span> 刷新
        </button>
        <button @click="openCreate" class="cyber-btn cyber-btn-primary">+ 登记资产</button>
      </div>
    </div>

    <!-- 资产卡片矩阵 -->
    <div
      v-if="loading && assets.length === 0"
      class="cyber-card py-20 text-center"
      :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
    >
      <div class="animate-pulse-cyber" :style="{ color: 'var(--accent-cyan)', fontSize: '24px' }">◈</div>
      <p class="text-sm mt-2">SCANNING ASSETS...</p>
    </div>

    <div
      v-else-if="assets.length === 0"
      class="cyber-card py-20 text-center"
      :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
    >
      <div :style="{ color: 'var(--accent-magenta)', fontSize: '32px' }">∅</div>
      <p class="text-sm mt-2">// 暂无资产，点击「登记资产」开始</p>
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      <div
        v-for="a in assets"
        :key="a.id"
        class="asset-card cyber-card cyber-corners p-4 cursor-pointer group"
        @click="goDetail(a.id)"
      >
        <!-- 顶部：项目名 + 状态灯 -->
        <div class="flex items-start justify-between mb-3">
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span
                class="status-dot"
                :class="a._online ? 'online' : 'offline'"
                :title="a._online ? 'ONLINE' : 'OFFLINE'"
              ></span>
              <h3
                class="text-base truncate"
                :style="{ fontFamily: 'var(--font-heading)', letterSpacing: '1px', color: 'var(--text-primary)' }"
              >{{ a.project_name }}</h3>
            </div>
            <div class="text-xs mt-1 truncate" :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-code)' }">
              {{ a.db_schema }}
            </div>
          </div>
          <span class="cyber-tag cyber-tag-muted shrink-0">{{ a.db_kind }}</span>
        </div>

        <!-- 连接信息 -->
        <div class="text-xs space-y-1 mb-3" :style="{ fontFamily: 'var(--font-code)' }">
          <div class="flex justify-between">
            <span :style="{ color: 'var(--text-muted)' }">HOST</span>
            <span :style="{ color: 'var(--text-secondary)' }">{{ a.db_host }}:{{ a.db_port }}</span>
          </div>
          <div class="flex justify-between">
            <span :style="{ color: 'var(--text-muted)' }">USER</span>
            <span :style="{ color: 'var(--text-secondary)' }">{{ a.db_user }}</span>
          </div>
        </div>

        <!-- 数据指标 -->
        <div class="grid grid-cols-2 gap-2 mb-3">
          <div
            class="rounded p-2 text-center"
            :style="{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }"
          >
            <div class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">TABLES</div>
            <div class="text-sm" :style="{ color: 'var(--accent-cyan)', fontFamily: 'var(--font-code)', fontWeight: 700 }">
              {{ a._tablesLoading ? '···' : (a._tablesCount ?? '-') }}
            </div>
          </div>
          <div
            class="rounded p-2 text-center"
            :style="{ background: 'var(--bg-elevated)', border: '1px solid var(--border)' }"
          >
            <div class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">ROWS</div>
            <div class="text-sm" :style="{ color: 'var(--accent-green)', fontFamily: 'var(--font-code)', fontWeight: 700 }">
              {{ a._tablesLoading ? '···' : formatCount(a._rowsTotal ?? 0) }}
            </div>
          </div>
        </div>

        <!-- 描述 -->
        <div
          v-if="a.description"
          class="text-[11px] mb-3 truncate"
          :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }"
        >// {{ a.description }}</div>

        <!-- 操作 -->
        <div class="flex items-center justify-between pt-2" :style="{ borderTop: '1px solid var(--border)' }">
          <span class="text-[10px]" :style="{ color: 'var(--text-muted)', fontFamily: 'var(--font-code)' }">
            ID:{{ a.id }}
          </span>
          <div class="flex gap-1" @click.stop>
            <button
              @click="goDetail(a.id)"
              class="cyber-btn cyber-btn-ghost"
              style="padding: 3px 8px; font-size: 10px"
            >进入 →</button>
            <button
              @click="deleteAsset(a)"
              class="cyber-btn cyber-btn-danger"
              style="padding: 3px 8px; font-size: 10px"
            >删除</button>
          </div>
        </div>
      </div>
    </div>

    <!-- 登记资产抽屉（右侧滑出） -->
    <Teleport to="body">
      <Transition name="drawer">
        <div v-if="showCreate" class="cyber-overlay" @click.self="closeCreate" style="background: rgba(0,0,0,0.5)">
          <aside
            class="cyber-drawer"
            @click.stop
          >
            <!-- 抽屉头 -->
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
                  AES-256-GCM 加密存储 · 密钥由服务端 .env 注入
                </p>
              </div>
              <button @click="closeCreate" class="text-xl leading-none" :style="{ color: 'var(--text-muted)' }">×</button>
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
                    class="text-[11px] px-2 py-1 rounded transition-all preset-btn"
                  >{{ preset.project_name }} / {{ preset.db_schema }}</button>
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
              >⚠ {{ formError }}</div>
            </div>

            <!-- 抽屉底 -->
            <div
              class="px-5 py-3 flex justify-end gap-2"
              :style="{ borderTop: '1px solid var(--border-accent)', background: 'var(--bg-elevated)' }"
            >
              <button @click="closeCreate" class="cyber-btn cyber-btn-ghost">取消</button>
              <button @click="submitCreate" :disabled="submitting" class="cyber-btn cyber-btn-primary">
                {{ submitting ? '提交中...' : '▶ 登记' }}
              </button>
            </div>
          </aside>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { assetApi } from '@/api'

const router = useRouter()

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

const presets = [
  { project_name: '效率工具', db_schema: 'db_ranxin_tools', db_user: 'tools_app' },
  { project_name: '记忆中枢', db_schema: 'db_ranxin_memory', db_user: 'memory_app' },
  { project_name: '公共库', db_schema: 'db_ranxin_common', db_user: 'db_admin_app' },
  { project_name: 'DB-Admin', db_schema: 'db_admin', db_user: 'db_admin_app' },
]

// KPI 仪表盘
const kpiList = computed(() => {
  const totalAssets = assets.value.length
  const onlineAssets = assets.value.filter((a) => a._online).length
  const totalTables = assets.value.reduce((s, a) => s + (a._tablesCount ?? 0), 0)
  const totalRows = assets.value.reduce((s, a) => s + (a._rowsTotal ?? 0), 0)
  const anyLoading = assets.value.some((a) => a._tablesLoading)
  return [
    {
      label: 'TOTAL ASSETS',
      value: totalAssets,
      hint: '已登记资产数',
      color: 'var(--accent-cyan)',
      glow: 'var(--glow-cyan)',
      loading: loading.value,
    },
    {
      label: 'ONLINE',
      value: `${onlineAssets}/${totalAssets}`,
      hint: '数据库可达数',
      color: 'var(--accent-green)',
      glow: 'var(--glow-green)',
      loading: anyLoading,
    },
    {
      label: 'TABLES',
      value: totalTables,
      hint: '跨库总表数',
      color: 'var(--accent-cyan)',
      glow: 'var(--glow-cyan)',
      loading: anyLoading,
    },
    {
      label: 'ROWS',
      value: formatCount(totalRows),
      hint: '跨库总行数',
      color: 'var(--accent-orange)',
      glow: 'var(--glow-orange)',
      loading: anyLoading,
    },
  ]
})

function formatCount(n: number): string {
  if (n == null) return '-'
  if (n < 1000) return String(n)
  if (n < 1000000) return (n / 1000).toFixed(1) + 'K'
  return (n / 1000000).toFixed(1) + 'M'
}

function applyPreset(p: { project_name: string; db_schema: string; db_user: string }) {
  form.project_name = p.project_name
  form.db_schema = p.db_schema
  form.db_user = p.db_user
}

async function loadAssets() {
  loading.value = true
  try {
    const res = await assetApi.list()
    // 初始化扩展字段
    assets.value = (res.data || []).map((a: any) => ({
      ...a,
      _online: false,
      _tablesCount: 0,
      _rowsTotal: 0,
      _tablesLoading: true,
    }))
    // 并发探测每个资产的表数量和总行数
    probeAssets()
  } catch (e) {
    console.error('load assets failed', e)
  } finally {
    loading.value = false
  }
}

async function probeAssets() {
  await Promise.allSettled(
    assets.value.map(async (a) => {
      try {
        const res = await assetApi.tables(a.id)
        const tables = res.data || []
        a._tablesCount = tables.length
        a._rowsTotal = tables.reduce(
          (sum: number, t: any) => sum + (Number(t.row_count) || 0),
          0,
        )
        a._online = true
      } catch (e) {
        a._online = false
        a._tablesCount = 0
        a._rowsTotal = 0
      } finally {
        a._tablesLoading = false
      }
    }),
  )
}

function goDetail(id: number) {
  router.push(`/asset-center/${id}`)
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

<style scoped>
/* 状态指示灯 */
.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.status-dot.online {
  background: var(--accent-green);
  box-shadow: 0 0 8px var(--accent-green), 0 0 4px var(--accent-green);
  animation: pulse 2s ease-in-out infinite;
}
.status-dot.offline {
  background: var(--accent-magenta);
  box-shadow: 0 0 6px var(--accent-magenta);
}

/* 资产卡片悬浮扫光 */
.asset-card {
  transition: all var(--transition-base);
  overflow: hidden;
}
.asset-card::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 2px;
  background: linear-gradient(90deg, transparent, var(--accent-cyan), transparent);
  transform: translateX(-100%);
  transition: transform 0.5s ease;
  pointer-events: none;
}
.asset-card:hover {
  border-color: var(--accent-cyan);
  box-shadow: 0 0 24px var(--glow-cyan);
  transform: translateY(-2px);
}
.asset-card:hover::after {
  transform: translateX(100%);
}

/* 预设按钮 */
.preset-btn {
  background: transparent;
  border: 1px solid var(--border);
  color: var(--text-secondary);
  font-family: var(--font-code);
}
.preset-btn:hover {
  border-color: var(--accent-cyan);
  color: var(--accent-cyan);
  box-shadow: 0 0 8px var(--glow-cyan);
}

/* 抽屉 */
.cyber-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: 480px;
  max-width: 100vw;
  background: var(--bg-surface);
  border-left: 1px solid var(--accent-cyan);
  box-shadow: -20px 0 40px var(--glow-cyan), var(--shadow-lg);
  display: flex;
  flex-direction: column;
  z-index: var(--z-modal);
}

/* 抽屉滑入/滑出动画 */
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity var(--transition-base);
}
.drawer-enter-active .cyber-drawer,
.drawer-leave-active .cyber-drawer {
  transition: transform var(--transition-base);
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .cyber-drawer,
.drawer-leave-to .cyber-drawer {
  transform: translateX(100%);
}

/* KPI 卡片悬浮 */
.cyber-card:hover {
  border-color: var(--border-accent);
}
</style>
