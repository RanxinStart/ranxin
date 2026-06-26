<script setup lang="ts">
import { usePopupVisible, usePopupMethods } from '@stardev/fn-component-gen'
import { X } from 'lucide-vue-next'

const props = defineProps<{
  title?: string
  width?: string
}>()

const visible = usePopupVisible()
const { close, confirm } = usePopupMethods()

// We can add a simple slide up and fade animation via Tailwind classes
// handled by a Transition component if we wanted, but for simplicity
// and keeping with fn-component-gen's conditional rendering, we rely on the parent or internal state.
</script>

<template>
  <Transition name="fade">
    <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
      <div 
        class="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl rounded-2xl overflow-hidden transform transition-all duration-300 scale-100 opacity-100"
        :style="{ width: props.width || '400px', maxWidth: '90vw' }"
      >
        <!-- Header -->
        <div class="px-6 py-4 flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800">
          <h3 class="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
            {{ title || 'Dialog' }}
          </h3>
          <button 
            @click="close" 
            class="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Body -->
        <div class="p-6 text-zinc-600 dark:text-zinc-400">
          <slot></slot>
        </div>

        <!-- Footer -->
        <div class="px-6 py-4 bg-zinc-50 dark:bg-zinc-800/50 flex justify-end gap-3 border-t border-zinc-100 dark:border-zinc-800">
          <slot name="footer">
            <button 
              @click="close" 
              class="px-4 py-2 rounded-lg text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
            >
              Cancel
            </button>
            <button 
              @click="() => confirm()" 
              class="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
            >
              Confirm
            </button>
          </slot>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}
.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
.fade-enter-active .transform,
.fade-leave-active .transform {
  transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.fade-enter-from .transform,
.fade-leave-to .transform {
  transform: scale(0.95) translateY(10px);
  opacity: 0;
}
</style>
