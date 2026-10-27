<script setup lang="ts">
import PageHeading from '../components/PageHeading.vue'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  UserPlus,
  Pencil,
  KeyRound,
  Trash2,
  RefreshCw,
  X,
  CheckCircle2,
  XCircle,
} from 'lucide-vue-next'
import {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  changeUserPassword,
} from '../api'
import { currentUser } from '../auth'

/** 用户列表项 */
interface User {
  id: number
  username: string
  role: string
  is_active: boolean
  last_login_at: string | null
  created_at: string
}

/** 角色定义 */
const ROLE_OPTIONS = [
  { value: 'super_admin', label: '超级管理员' },
  { value: 'admin', label: '管理员' },
  { value: 'viewer', label: '只读用户' },
]

/** 弹窗模式 */
type DialogMode = 'create' | 'edit' | 'password' | 'delete'

/** 弹窗状态 */
interface DialogState {
  mode: DialogMode | null
  target: User | null
}

const users = ref<User[]>([])
const loading = ref(false)
const error = ref('')

const dialog = reactive<DialogState>({ mode: null, target: null })

/** 创建/编辑/改密表单 */
const form = reactive({
  username: '',
  password: '',
  role: 'viewer',
  is_active: true,
})

const submitting = ref(false)
const dialogError = ref('')

/** 角色中文标签 */
function roleLabel(role: string) {
  return ROLE_OPTIONS.find(r => r.value === role)?.label || role
}

/** 角色标签样式 */
function roleClass(role: string) {
  switch (role) {
    case 'super_admin': return 'text-rx-primary bg-rx-primary/10 border-rx-primary/20'
    case 'admin': return 'text-rx-success bg-rx-success/10 border-rx-success/20'
    case 'viewer': return 'text-rx-muted bg-rx-muted/10 border-rx-muted/20'
    default: return 'text-rx-text bg-white/5 border-rx-border'
  }
}

/** 当前登录用户是否为目标用户（禁止删除自己） */
function isSelf(u: User) {
  return currentUser.value?.user_id === u.id
}

/** 弹窗标题 */
const dialogTitle = computed(() => {
  switch (dialog.mode) {
    case 'create': return '新建用户'
    case 'edit': return '编辑用户'
    case 'password': return '修改密码'
    case 'delete': return '删除用户'
    default: return ''
  }
})

async function loadUsers() {
  loading.value = true
  error.value = ''
  try {
    const res = await getUsers() as { data: User[] }
    users.value = res.data
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

/** 打开创建弹窗 */
function openCreate() {
  dialog.mode = 'create'
  dialog.target = null
  form.username = ''
  form.password = ''
  form.role = 'viewer'
  form.is_active = true
  dialogError.value = ''
}

/** 打开编辑弹窗 */
function openEdit(u: User) {
  dialog.mode = 'edit'
  dialog.target = u
  form.username = u.username
  form.role = u.role
  form.is_active = u.is_active
  dialogError.value = ''
}

/** 打开改密弹窗 */
function openPassword(u: User) {
  dialog.mode = 'password'
  dialog.target = u
  form.password = ''
  dialogError.value = ''
}

/** 打开删除确认弹窗 */
function openDelete(u: User) {
  dialog.mode = 'delete'
  dialog.target = u
  dialogError.value = ''
}

function closeDialog() {
  dialog.mode = null
  dialog.target = null
  dialogError.value = ''
  submitting.value = false
}

/** 提交弹窗 */
async function submitDialog() {
  if (!dialog.mode || submitting.value) return
  submitting.value = true
  dialogError.value = ''
  try {
    switch (dialog.mode) {
      case 'create':
        await createUser(form.username.trim(), form.password, form.role)
        break
      case 'edit':
        if (!dialog.target) break
        await updateUser(dialog.target.id, {
          username: form.username.trim(),
          role: form.role,
          is_active: form.is_active,
        })
        break
      case 'password':
        if (!dialog.target) break
        await changeUserPassword(dialog.target.id, form.password)
        break
      case 'delete':
        if (!dialog.target) break
        await deleteUser(dialog.target.id)
        break
    }
    closeDialog()
    await loadUsers()
  } catch (e: any) {
    dialogError.value = e.message
  } finally {
    submitting.value = false
  }
}

onMounted(loadUsers)
</script>

<template>
  <div>
    <div class="flex items-center justify-between mb-6">
      <PageHeading />
      <div class="flex items-center gap-2">
        <button
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="loadUsers"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          @click="openCreate"
        >
          <UserPlus class="w-4 h-4" />
          新建用户
        </button>
      </div>
    </div>

    <div v-if="error" class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20">
      {{ error }}
    </div>

    <div class="bg-rx-panel border border-rx-border rounded-xl overflow-x-auto">
      <table class="w-full text-left text-sm">
        <thead class="bg-rx-bg border-b border-rx-border text-rx-muted">
          <tr>
            <th class="px-4 py-3 font-medium">ID</th>
            <th class="px-4 py-3 font-medium">用户名</th>
            <th class="px-4 py-3 font-medium">角色</th>
            <th class="px-4 py-3 font-medium">状态</th>
            <th class="px-4 py-3 font-medium">最后登录</th>
            <th class="px-4 py-3 font-medium">创建时间</th>
            <th class="px-4 py-3 font-medium text-right">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="u in users"
            :key="u.id"
            class="border-b border-rx-border last:border-0 hover:bg-rx-panel-elevated/50"
          >
            <td class="px-4 py-3 font-mono text-rx-muted">{{ u.id }}</td>
            <td class="px-4 py-3 font-medium">
              {{ u.username }}
              <span v-if="isSelf(u)" class="ml-2 text-xs text-rx-primary">(我)</span>
            </td>
            <td class="px-4 py-3">
              <span class="px-2 py-0.5 rounded border text-xs" :class="roleClass(u.role)">
                {{ roleLabel(u.role) }}
              </span>
            </td>
            <td class="px-4 py-3">
              <span
                v-if="u.is_active"
                class="flex items-center gap-1 text-rx-success text-xs"
              >
                <CheckCircle2 class="w-3.5 h-3.5" />
                启用
              </span>
              <span v-else class="flex items-center gap-1 text-rx-danger text-xs">
                <XCircle class="w-3.5 h-3.5" />
                禁用
              </span>
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ u.last_login_at ? new Date(u.last_login_at).toLocaleString() : '从未登录' }}
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ new Date(u.created_at).toLocaleString() }}
            </td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-2">
                <button
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-primary"
                  title="编辑"
                  @click="openEdit(u)"
                >
                  <Pencil class="w-4 h-4" />
                </button>
                <button
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-warning"
                  title="修改密码"
                  @click="openPassword(u)"
                >
                  <KeyRound class="w-4 h-4" />
                </button>
                <button
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-danger disabled:opacity-30 disabled:cursor-not-allowed"
                  title="删除"
                  :disabled="isSelf(u)"
                  @click="openDelete(u)"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </td>
          </tr>
          <tr v-if="users.length === 0 && !loading">
            <td colspan="7" class="px-4 py-8 text-center text-rx-muted">
              暂无用户，点击右上角新建用户
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- 弹窗 -->
    <div
      v-if="dialog.mode"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="closeDialog"
    >
      <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <!-- 头部 -->
        <div class="flex items-center justify-between px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">{{ dialogTitle }}</h3>
          <button
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeDialog"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- 内容 -->
        <div class="px-5 py-4 space-y-4">
          <div v-if="dialogError" class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm">
            {{ dialogError }}
          </div>

          <!-- 删除确认 -->
          <div v-if="dialog.mode === 'delete'" class="text-sm text-rx-text-secondary">
            确定要删除用户
            <span class="font-semibold text-rx-text">{{ dialog.target?.username }}</span>
            吗？此操作不可撤销。
          </div>

          <!-- 创建 / 编辑 -->
          <template v-else-if="dialog.mode === 'create' || dialog.mode === 'edit'">
            <div>
              <label class="block text-sm text-rx-muted mb-1">用户名</label>
              <input
                v-model="form.username"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入用户名"
              />
            </div>
            <div>
              <label class="block text-sm text-rx-muted mb-1">角色</label>
              <select
                v-model="form.role"
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
              >
                <option v-for="r in ROLE_OPTIONS" :key="r.value" :value="r.value">{{ r.label }}</option>
              </select>
            </div>
            <div v-if="dialog.mode === 'edit'">
              <label class="block text-sm text-rx-muted mb-1">状态</label>
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  v-model="form.is_active"
                  type="checkbox"
                  class="w-4 h-4 rounded border-rx-border bg-rx-bg accent-rx-primary"
                />
                <span class="text-sm text-rx-text">启用账户</span>
              </label>
            </div>
            <div v-if="dialog.mode === 'create'">
              <label class="block text-sm text-rx-muted mb-1">密码</label>
              <input
                v-model="form.password"
                type="password"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入密码"
              />
            </div>
          </template>

          <!-- 改密 -->
          <template v-else-if="dialog.mode === 'password'">
            <div class="text-sm text-rx-text-secondary">
              正在为 <span class="font-semibold text-rx-text">{{ dialog.target?.username }}</span> 设置新密码
            </div>
            <div>
              <label class="block text-sm text-rx-muted mb-1">新密码</label>
              <input
                v-model="form.password"
                type="password"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入新密码"
              />
            </div>
          </template>
        </div>

        <!-- 底部 -->
        <div class="flex justify-end gap-3 px-5 py-4 border-t border-rx-border">
          <button
            type="button"
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
            @click="closeDialog"
          >
            取消
          </button>
          <button
            type="button"
            class="px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            :class="dialog.mode === 'delete' ? 'bg-rx-danger hover:bg-rx-danger/90 text-white' : 'bg-rx-primary hover:bg-rx-primary-hover'"
            :disabled="submitting"
            @click="submitDialog"
          >
            {{ submitting ? '处理中...' : (dialog.mode === 'delete' ? '确认删除' : '保存') }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
