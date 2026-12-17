<script setup lang="ts">
import { X } from "@lucide/vue";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { useAppFolderMotion } from "@/composables/useAppFolderMotion";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  title: string;
  description: string;
  isEntry: (path: string) => boolean;
}>();
const emit = defineEmits<{ dismiss: [] }>();
const { heading, closing, onOpenChange, onAnimationEnd, launchEntry, restoreFocus } =
  useAppFolderMotion(
    () => emit("dismiss"),
    (path) => props.isEntry(path),
  );
</script>

<template>
  <DialogRoot :open="true" @update:open="onOpenChange">
    <DialogPortal>
      <DialogOverlay
        :data-motion="closing ? 'closing' : 'opening'"
        class="app-folder-backdrop fixed inset-0 z-[800] bg-slate-950/35 backdrop-blur-md dark:bg-slate-950/45"
        data-app-folder-backdrop
      />
      <DialogContent
        v-bind="$attrs"
        data-app-folder-surface
        :data-motion="closing ? 'closing' : 'opening'"
        class="app-folder-surface fixed top-1/2 left-1/2 z-[801] flex h-[min(32.5rem,calc(100dvh-32px))] w-[min(42rem,calc(100vw-24px))] -translate-1/2 flex-col gap-3 text-ink outline-none sm:gap-5"
        @animationend.self="onAnimationEnd"
        @click.capture="launchEntry"
        @open-auto-focus.prevent="heading?.focus({ preventScroll: true })"
        @close-auto-focus.prevent="restoreFocus"
      >
        <DialogTitle as-child>
          <h1
            ref="heading"
            tabindex="-1"
            class="text-center text-2xl font-medium tracking-wide text-white drop-shadow-md outline-none sm:text-3xl"
          >
            {{ title }}
          </h1>
        </DialogTitle>
        <DialogDescription class="sr-only">{{ description }}</DialogDescription>
        <section
          class="folder-glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[32px] border border-white/55 bg-surface/80 text-ink shadow-2xl ring-1 ring-ink/5 backdrop-blur-3xl backdrop-saturate-150 sm:rounded-[44px] dark:border-white/20 dark:bg-surface/85"
        >
          <div class="flex shrink-0 items-center gap-1 px-3 pt-4 pb-3 sm:gap-2 sm:px-6 sm:pt-6">
            <slot name="toolbar" />
            <DialogClose
              :aria-label="`收起${title}`"
              :title="`收起${title}`"
              class="grid size-8 shrink-0 place-items-center rounded-full hover:bg-surface/60 sm:size-9"
              ><X :size="17" /></DialogClose
            >
          </div>

          <slot />
        </section>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .app-folder-surface[data-motion="opening"] {
    animation: unfold-app-folder 240ms cubic-bezier(0.2, 0.82, 0.2, 1) both;
  }
  .app-folder-surface[data-motion="closing"] {
    animation: fold-app-folder 150ms ease-in both;
  }
  .app-folder-backdrop[data-motion="opening"] {
    animation: reveal-app-folder-backdrop 200ms ease-out both;
  }
  .app-folder-backdrop[data-motion="closing"] {
    animation: reveal-app-folder-backdrop 150ms ease-in reverse both;
  }
}
@keyframes unfold-app-folder {
  from {
    opacity: 0;
    transform: translateY(12px) scale(0.9);
  }
}
@keyframes fold-app-folder {
  to {
    opacity: 0;
    transform: translateY(8px) scale(0.92);
  }
}
@keyframes reveal-app-folder-backdrop {
  from {
    opacity: 0;
  }
}
@media (prefers-reduced-transparency: reduce) {
  .folder-glass {
    background: var(--color-surface);
    backdrop-filter: none;
  }
}
</style>
