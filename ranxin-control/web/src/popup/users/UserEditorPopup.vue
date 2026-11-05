<script setup lang="ts">
import { X } from "lucide-vue-next";
import { AlertDialogCancel, DialogClose } from "reka-ui";
import type { useUserManagement } from "@/composables/useUserManagement";
import PopupFrame from "@/popup/base/PopupFrame.vue";

const { model } = defineProps<{ model: ReturnType<typeof useUserManagement> }>();
const {
  ROLE_OPTIONS,
  dialog,
  form,
  submitting,
  dialogError,
  dialogTitle,
  closeDialog,
  submitDialog,
} = model;
</script>

<template>
  <PopupFrame
    :model-value="Boolean(dialog.mode)"
    :title="dialogTitle"
    :busy="submitting"
    :alert="dialog.mode === 'delete'"
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    @update:model-value="!$event && closeDialog()"
    ><template v-if="dialog.mode"
      ><div class="flex min-h-0 flex-col">
        <!-- 头部 -->
        <div class="flex shrink-0 items-center justify-between border-b border-rx-border px-5 py-4">
          <h3 class="text-base font-semibold text-rx-text">{{ dialogTitle }}</h3>
          <button
            type="button"
            class="p-1 rounded-md text-rx-text-tertiary hover:bg-rx-panel-elevated"
            aria-label="关闭"
            @click="closeDialog"
            :disabled="submitting"
          >
            <X class="w-4 h-4" />
          </button>
        </div>

        <!-- 内容 -->
        <div class="min-h-0 flex-auto space-y-4 overflow-y-auto px-5 py-4">
          <div
            v-if="dialogError"
            class="p-3 rounded-lg bg-rx-danger/10 text-rx-danger border border-rx-danger/20 text-sm"
          >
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
              <label for="usermanagement-field-1" class="block text-sm text-rx-muted mb-1"
                >用户名</label
              >
              <input
                id="usermanagement-field-1"
                v-model="form.username"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入用户名"
              >
            </div>
            <div>
              <label for="usermanagement-field-2" class="block text-sm text-rx-muted mb-1"
                >角色</label
              >
              <select
                id="usermanagement-field-2"
                v-model="form.role"
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
              >
                <option v-for="r in ROLE_OPTIONS" :key="r.value" :value="r.value">
                  {{ r.label }}
                </option>
              </select>
            </div>
            <div v-if="dialog.mode === 'edit'">
              <span class="block text-sm text-rx-muted mb-1">状态</span>
              <label class="flex items-center gap-2 cursor-pointer">
                <input
                  v-model="form.is_active"
                  type="checkbox"
                  class="w-4 h-4 rounded border-rx-border bg-rx-bg accent-rx-primary"
                >
                <span class="text-sm text-rx-text">启用账户</span>
              </label>
            </div>
            <div v-if="dialog.mode === 'create'">
              <label for="usermanagement-field-3" class="block text-sm text-rx-muted mb-1"
                >密码</label
              >
              <input
                id="usermanagement-field-3"
                v-model="form.password"
                type="password"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入密码"
              >
            </div>
          </template>

          <!-- 改密 -->
          <template v-else-if="dialog.mode === 'password'">
            <div class="text-sm text-rx-text-secondary">
              正在为
              <span class="font-semibold text-rx-text">{{ dialog.target?.username }}</span>
              设置新密码
            </div>
            <div>
              <label for="usermanagement-field-4" class="block text-sm text-rx-muted mb-1"
                >新密码</label
              >
              <input
                id="usermanagement-field-4"
                v-model="form.password"
                type="password"
                required
                class="w-full px-3 py-2 bg-rx-bg border border-rx-border rounded-lg focus:outline-none focus:border-rx-primary"
                placeholder="请输入新密码"
              >
            </div>
          </template>
        </div>

        <!-- 底部 -->
        <div class="flex shrink-0 justify-end gap-3 border-t border-rx-border px-5 py-4">
          <component :is="dialog.mode === 'delete' ? AlertDialogCancel : DialogClose" as-child
            ><button
              type="button"
              class="px-4 py-2 rounded-lg border border-rx-border hover:bg-rx-panel-elevated"
              :disabled="submitting"
            >
              取消
            </button></component
          >
          <button
            type="button"
            class="px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            :class="
              dialog.mode === 'delete'
                ? 'bg-rx-danger hover:bg-rx-danger/90 text-rx-on-danger'
                : 'bg-rx-primary hover:bg-rx-primary-hover text-rx-on-primary'
            "
            :disabled="submitting"
            @click="submitDialog"
          >
            {{ submitting ? "处理中..." : dialog.mode === "delete" ? "确认删除" : "保存" }}
          </button>
        </div>
      </div></template
    ></PopupFrame
  >
</template>
