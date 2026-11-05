<script setup lang="ts">
import { CheckCircle2, Info, XCircle } from "@lucide/vue";
import { useToast } from "@/composables/useToast";

const { toasts, remove } = useToast();
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed top-4 left-1/2 -translate-x-1/2 z-[9999] flex flex-col items-center gap-2 pointer-events-none"
    >
      <TransitionGroup
        enter-active-class="transition-all duration-300 ease-out"
        enter-from-class="opacity-0 -translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition-all duration-200 ease-in"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 -translate-y-2"
      >
        <button
          v-for="t in toasts"
          :key="t.id"
          type="button"
          @click="remove(t.id)"
          class="pointer-events-auto cursor-pointer text-left flex items-center gap-2 px-4 py-2.5 rounded-[2px] backdrop-blur-md text-sm font-medium border"
          :class="{
            'bg-emerald-500/12 text-emerald-800 border-emerald-700/30': t.type === 'success',
            'bg-red-500/12 text-red-800 border-red-700/30': t.type === 'error',
            'bg-sky/10 text-sky border-sky/30': t.type === 'info',
          }"
        >
          <component
            :is="t.type === 'success' ? CheckCircle2 : t.type === 'error' ? XCircle : Info"
            class="w-4 h-4 shrink-0"
          />
          <span>{{ t.message }}</span>
        </button>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
