<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { usePopupMethods, usePopupVisible } from "@stardev/fn-component-gen";
import { nextTick, ref, watch } from "vue";

defineProps<{
  title: string;
  description?: string;
  lines: string[];
  confirmText: string;
  tone?: "danger" | "neutral";
}>();

const visible = usePopupVisible();
const { close, confirm } = usePopupMethods();
const cancel = ref<HTMLButtonElement>();

watch(
  visible,
  async (open) => {
    if (!open) return;
    await nextTick();
    cancel.value?.focus({ preventScroll: true });
  },
  { immediate: true },
);
</script>
<template>
  <Transition name="rx-confirm">
    <div
      v-if="visible"
      class="pointer-events-auto absolute inset-0 z-80 flex items-center justify-center bg-black/35 p-4"
    >
      <Transition name="rx-confirm-pop" appear>
        <section
          role="dialog"
          aria-modal="true"
          :aria-label="title"
          class="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-2xl"
          @keydown.esc.stop.prevent="close(undefined)"
        >
          <div class="flex items-start gap-3 px-5 pt-5">
            <span
              class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full"
              :class="tone === 'danger' ? 'bg-ochre/12 text-ochre' : 'bg-accent-soft text-accent'"
            >
              <AlertTriangle :size="18" />
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="break-words font-semibold">{{ title }}</h2>
              <p v-if="description" class="mt-1 text-xs leading-5 text-ink-soft">
                {{ description }}
              </p>
            </div>
          </div>
          <ul v-if="lines.length" class="mt-3 max-h-52 overflow-auto px-5 text-sm text-ink-soft">
            <li v-for="line in lines" :key="line" class="py-1">{{ line }}</li>
          </ul>
          <div class="mt-4 flex justify-end gap-2 border-t border-line px-5 py-3">
            <button ref="cancel" type="button" class="btn-quiet" @click="close(undefined)">
              取消
            </button>
            <button
              type="button"
              class="btn-quiet"
              :class="tone === 'danger' ? 'text-ochre' : ''"
              @click="confirm(true)"
            >
              {{ confirmText }}
            </button>
          </div>
        </section>
      </Transition>
    </div>
  </Transition>
</template>
<style scoped>
.rx-confirm-enter-active {
  transition: opacity 0.18s ease;
}
.rx-confirm-leave-active {
  transition: opacity 0.16s ease;
}
.rx-confirm-enter-from,
.rx-confirm-leave-to {
  opacity: 0;
}
.rx-confirm-pop-enter-active {
  transition:
    transform 0.24s cubic-bezier(0.34, 1.4, 0.64, 1),
    opacity 0.2s ease;
}
.rx-confirm-pop-leave-active {
  transition:
    transform 0.14s ease,
    opacity 0.14s ease;
}
.rx-confirm-pop-enter-from,
.rx-confirm-pop-leave-to {
  opacity: 0;
  transform: scale(0.94);
}
</style>
