<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";

defineProps<{
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: "danger" | "warning" | "info";
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
</script>

<template>
  <Transition name="confirm-fade">
    <div
      v-if="visible"
      role="dialog"
      class="fixed inset-0 z-[300] flex items-center justify-center bg-ink-deep/70 backdrop-blur-sm p-4"
      @click.self="close(undefined)"
      @keydown.self.enter="close(undefined)"
      @keydown.self.space.prevent="close(undefined)"
    >
      <Transition name="confirm-pop" appear>
        <div class="dialog-box w-full max-w-sm overflow-hidden rounded-[3px]">
          <!-- 图标 + 消息 -->
          <div class="px-6 pt-6 pb-2 flex flex-col items-center text-center">
            <div
              class="w-12 h-12 rounded-full flex items-center justify-center mb-4"
              :class="{
                'bg-red-500/10 text-red-500': variant === 'danger' || !variant,
                'bg-yellow-500/10 text-yellow-500': variant === 'warning',
                'bg-blue-500/10 text-sky': variant === 'info',
              }"
            >
              <AlertTriangle class="w-6 h-6" />
            </div>
            <h3 class="text-base font-serif font-semibold tracking-[0.04em] text-moon mb-2">
              {{ title || "请确认" }}
            </h3>
            <p class="text-sm text-moon-dim leading-relaxed">
              {{ message }}
            </p>
          </div>

          <!-- 按钮 -->
          <div class="px-6 py-5 flex gap-3">
            <button
              type="button"
              @click="close(undefined)"
              class="flex-1 px-4 py-2.5 text-sm font-medium text-moon-dim bg-moon/[0.06] border border-moon/10 hover:bg-moon/10 rounded-[2px] transition-colors"
            >
              {{ cancelText || "取消" }}
            </button>
            <button
              type="button"
              @click="confirm(true)"
              class="flex-1 px-4 py-2.5 text-sm font-semibold rounded-[2px] transition-colors"
              :class="{
                'bg-red-500 hover:bg-red-600 text-white': variant === 'danger' || !variant,
                'bg-yellow-500 hover:bg-yellow-600 text-white': variant === 'warning',
                'bg-sky/80 hover:bg-sky text-ink': variant === 'info',
              }"
            >
              {{ confirmText || "确认" }}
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
