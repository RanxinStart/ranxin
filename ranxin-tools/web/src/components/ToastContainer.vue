<script setup lang="ts">
import { useToast } from '@/composables/useToast'
import { CheckCircle2, XCircle, Info } from 'lucide-vue-next'

const { toasts, remove } = useToast()
</script>

<template>
  <Teleport to="body">
    <div class="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 pointer-events-none">
      <TransitionGroup
        enter-active-class="transition-all duration-300 ease-out"
        enter-from-class="opacity-0 -translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition-all duration-200 ease-in"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 -translate-y-2"
      >
        <div
          v-for="t in toasts"
          :key="t.id"
          @click="remove(t.id)"
          class="pointer-events-auto cursor-pointer flex items-center gap-2 px-4 py-2 rounded-lg shadow-lg backdrop-blur-md text-sm font-medium border"
          :class="{
            'bg-emerald-500/90 text-white border-emerald-400': t.type === 'success',
            'bg-red-500/90 text-white border-red-400': t.type === 'error',
            'bg-blue-500/90 text-white border-blue-400': t.type === 'info',
          }"
        >
          <component
            :is="t.type === 'success' ? CheckCircle2 : t.type === 'error' ? XCircle : Info"
            class="w-4 h-4 shrink-0"
          />
          <span>{{ t.message }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
