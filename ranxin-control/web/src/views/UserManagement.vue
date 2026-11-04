<script setup lang="ts">
import {
  CheckCircle2,
  KeyRound,
  Pencil,
  RefreshCw,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-vue-next";
import PageHeading from "@/components/base/PageHeading.vue";
import { useUserManagement } from "@/composables/useUserManagement";
import UserEditorPopup from "@/popup/users/UserEditorPopup.vue";

const model = useUserManagement();
const {
  users,
  loading,
  error,
  roleLabel,
  roleClass,
  isSelf,
  loadUsers,
  openCreate,
  openEdit,
  openPassword,
  openDelete,
} = model;
</script>

<template>
  <div>
    <div class="flex flex-wrap items-start justify-between gap-4 mb-6">
      <PageHeading />
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="flex items-center gap-2 px-3 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
          @click="loadUsers"
        >
          <RefreshCw class="w-4 h-4" />
          刷新
        </button>
        <button
          type="button"
          class="flex items-center gap-2 px-4 py-2 bg-rx-primary text-rx-on-primary hover:bg-rx-primary-hover rounded-lg transition-colors"
          @click="openCreate"
        >
          <UserPlus class="w-4 h-4" />
          新建用户
        </button>
      </div>
    </div>

    <div
      v-if="error"
      class="mb-4 p-4 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20"
    >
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
              <span v-if="u.is_active" class="flex items-center gap-1 text-rx-success text-xs">
                <CheckCircle2 class="w-3.5 h-3.5" />
                启用
              </span>
              <span v-else class="flex items-center gap-1 text-rx-danger text-xs">
                <XCircle class="w-3.5 h-3.5" />
                禁用
              </span>
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ u.last_login_at ? new Date(u.last_login_at).toLocaleString() : "从未登录" }}
            </td>
            <td class="px-4 py-3 text-rx-muted">
              {{ new Date(u.created_at).toLocaleString() }}
            </td>
            <td class="px-4 py-3 text-right">
              <div class="flex items-center justify-end gap-2">
                <button
                  type="button"
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-primary"
                  title="编辑"
                  @click="openEdit(u)"
                >
                  <Pencil class="w-4 h-4" />
                </button>
                <button
                  type="button"
                  class="p-1.5 rounded hover:bg-rx-panel-elevated text-rx-warning"
                  title="修改密码"
                  @click="openPassword(u)"
                >
                  <KeyRound class="w-4 h-4" />
                </button>
                <button
                  type="button"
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
    <UserEditorPopup :model="model" />
  </div>
</template>
