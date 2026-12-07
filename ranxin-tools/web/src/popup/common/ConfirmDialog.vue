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
      class="fixed inset-0 z-[10000] flex items-center justify-center bg-ink/30 backdrop-blur-sm p-4"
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
                'bg-rose-500/10 text-rose-700': variant === 'danger' || !variant,
                'bg-amber-500/10 text-amber-700': variant === 'warning',
                'bg-blue-500/10 text-sky': variant === 'info',
              }"
            >
              <AlertTriangle class="w-6 h-6" />
            </div>
            <h3 class="text-base font-serif font-semibold tracking-[0.04em] text-ink mb-2">
              {{ title || "请确认" }}
            </h3>
            <p class="text-sm text-ink-dim leading-relaxed">
              {{ message }}
            </p>
          </div>

          <!-- 按钮 -->
          <div class="px-6 py-5 flex gap-3">
            <button
              type="button"
              @click="close(undefined)"
              class="flex-1 px-4 py-2.5 text-sm font-medium text-ink-dim bg-ink/[0.06] border border-ink/10 hover:bg-ink/10 rounded-[2px] transition-colors"
            >
              {{ cancelText || "取消" }}
            </button>
            <button
              type="button"
              @click="confirm(true)"
              class="flex-1 px-4 py-2.5 text-sm font-semibold rounded-[2px] transition-colors"
              :class="{
                'bg-rose-600 hover:bg-rose-700 text-white': variant === 'danger' || !variant,
                'bg-amber-600 hover:bg-amber-700 text-white': variant === 'warning',
                'bg-sky hover:bg-sky/85 text-white': variant === 'info',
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
