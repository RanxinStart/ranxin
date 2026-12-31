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
  isEntry?: (path: string) => boolean;
  trigger?: HTMLElement;
  focusSearch?: boolean;
}>();
const emit = defineEmits<{ dismiss: []; launch: [path: string] }>();
const dismiss = () => emit("dismiss");
const { heading, closing, fold, onOpenChange, onAnimationEnd, launchEntry, restoreFocus } =
  useAppFolderMotion(
    dismiss,
    (path) => props.isEntry?.(path) ?? false,
    () => props.trigger,
  );

function focusOnOpen() {
  const content = heading.value?.closest("[data-app-folder-surface]");
  const field =
    props.focusSearch && matchMedia("(pointer: fine)").matches
      ? content?.querySelector<HTMLInputElement>("[data-app-folder-search]")
      : undefined;
  (field || heading.value)?.focus({ preventScroll: true });
}
function select(path: string) {
  fold(() => {
    dismiss();
    emit("launch", path);
  });
}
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
        class="app-folder-surface select-none fixed top-1/2 left-1/2 z-[801] flex h-[min(39.5rem,calc(100dvh-24px))] w-[min(42rem,calc(100vw-24px))] -translate-1/2 flex-col gap-3 text-ink outline-none sm:gap-4 [&_input]:select-text [&_textarea]:select-text"
        @animationend.self="onAnimationEnd"
        @click.capture="launchEntry"
        @open-auto-focus.prevent="focusOnOpen"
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
          class="folder-glass relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[30px] border border-white/55 bg-surface/82 text-ink shadow-2xl ring-1 ring-ink/5 backdrop-blur-3xl backdrop-saturate-150 sm:rounded-[40px] dark:border-white/20 dark:bg-surface/85"
        >
          <div
            class="folder-toolbar shrink-0 items-center gap-2 px-3 pt-3 pb-2 sm:px-5 sm:pt-4 sm:pb-3"
            :data-has-actions="$slots.toolbar ? '' : undefined"
          >
            <div class="min-w-0 [grid-area:search]"><slot name="search" :select="select" /></div>
            <div
              v-if="$slots.toolbar"
              class="flex items-center justify-end gap-1.5 [grid-area:actions]"
            >
              <slot name="toolbar" />
            </div>
            <DialogClose
              :aria-label="`收起${title}`"
              :title="`收起${title}`"
              class="grid size-8 shrink-0 place-items-center rounded-full bg-ink/6 text-ink-soft [grid-area:close] hover:bg-surface/80 hover:text-ink sm:size-9"
              ><X :size="17" aria-hidden="true" /></DialogClose
            >
          </div>
          <div
            v-if="$slots.filters"
            class="max-h-[min(10rem,34dvh)] shrink-0 overflow-y-auto px-3 pb-2 sm:px-5 sm:pb-3"
          >
            <slot name="filters" />
          </div>
          <div
            class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-3 sm:px-5 sm:pb-4"
          >
            <slot :select="select" />
          </div>
        </section>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.folder-toolbar {
  display: grid;
  grid-template-areas: "search close";
  grid-template-columns: minmax(0, 1fr) auto;
}
.folder-toolbar[data-has-actions] {
  grid-template-areas: "search actions close";
  grid-template-columns: minmax(0, 1fr) auto auto;
}
@media (max-width: 480px) {
  .folder-toolbar[data-has-actions] {
    grid-template-areas: "search close" "actions actions";
    grid-template-columns: minmax(0, 1fr) auto;
  }
}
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
