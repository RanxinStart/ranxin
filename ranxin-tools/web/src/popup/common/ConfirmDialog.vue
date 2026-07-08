<script setup lang="ts">
import { X, AlertTriangle } from 'lucide-vue-next'
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'

const props = defineProps<{
  title?: string
  message: string
  confirmText?: string
  cancelText?: string
  variant?: 'danger' | 'warning' | 'info'
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()
</script>

<template>
  <Transition name="confirm-fade">
    <div v-if="visible" class="fixed inset-0 z-[300] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4" @click.self="close">
      <Transition name="confirm-pop" appear>
        <div class="w-full max-w-sm bg-white dark:bg-[#1c1c1e] rounded-2xl shadow-2xl border border-gray-200/50 dark:border-white/10 overflow-hidden">
          <!-- 图标 + 消息 -->
          <div class="px-6 pt-6 pb-2 flex flex-col items-center text-center">
            <div
              class="w-12 h-12 rounded-full flex items-center justify-center mb-4"
              :class="{
                'bg-red-500/10 text-red-500': variant === 'danger' || !variant,
                'bg-yellow-500/10 text-yellow-500': variant === 'warning',
                'bg-blue-500/10 text-blue-500': variant === 'info',
              }"
            >
              <AlertTriangle class="w-6 h-6" />
            </div>
            <h3 class="text-base font-semibold text-gray-900 dark:text-white mb-2">
              {{ title || '请确认' }}
            </h3>
            <p class="text-sm text-gray-500 dark:text-gray-400 leading-relaxed">
              {{ message }}
            </p>
          </div>

          <!-- 按钮 -->
          <div class="px-6 py-5 flex gap-3">
            <button
              @click="close"
              class="flex-1 px-4 py-2.5 text-sm font-medium text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-white/5 hover:bg-gray-200 dark:hover:bg-white/10 rounded-xl transition-colors"
            >
              {{ cancelText || '取消' }}
            </button>
            <button
              @click="confirm(true)"
              class="flex-1 px-4 py-2.5 text-sm font-semibold text-white rounded-xl transition-colors"
              :class="{
                'bg-red-500 hover:bg-red-600': variant === 'danger' || !variant,
                'bg-yellow-500 hover:bg-yellow-600': variant === 'warning',
                'bg-blue-500 hover:bg-blue-600': variant === 'info',
              }"
            >
              {{ confirmText || '确认' }}
            </button>
          </div>
        </div>
      </Transition>
    </div>
  </Transition>
</template>

<style scoped>
.confirm-fade-enter-active,
.confirm-fade-leave-active {
  transition: opacity 0.2s ease;
}
.confirm-fade-enter-from,
.confirm-fade-leave-to {
  opacity: 0;
}
.confirm-pop-enter-active {
  transition: all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.confirm-pop-leave-active {
  transition: all 0.15s ease;
}
.confirm-pop-enter-from {
  transform: scale(0.9);
  opacity: 0;
}
.confirm-pop-leave-to {
  transform: scale(0.95);
  opacity: 0;
}
</style>
