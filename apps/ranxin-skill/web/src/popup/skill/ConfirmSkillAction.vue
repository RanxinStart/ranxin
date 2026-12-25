<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { usePopupAll } from "@stardev/fn-component-gen";
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from "reka-ui";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const props = defineProps<{
  title: string;
  detail: string;
  confirmText: string;
  signal: AbortSignal;
}>();
const context = usePopupAll();

const settled = ref(false);
const open = computed(() => context.visible.value && !settled.value);

function accept() {
  if (settled.value) return;
  if (props.signal.aborted) {
    cancel();
    return;
  }
  settled.value = true;
  context.confirm(true);
}

function cancel() {
  if (settled.value) return;
  settled.value = true;
  context.close("cancel");
}
onMounted(() => {
  if (props.signal.aborted) cancel();
  else props.signal.addEventListener("abort", cancel, { once: true });
});
onBeforeUnmount(() => props.signal.removeEventListener("abort", cancel));
</script>

<template>
  <AlertDialogRoot
    :open="open"
    @update:open="
      (value) => {
        if (!value) cancel();
      }
    "
  >
    <AlertDialogPortal>
      <AlertDialogOverlay class="fixed inset-0 z-[80] bg-slate-950/45 backdrop-blur-[2px]" />
      <AlertDialogContent
        class="fixed top-1/2 left-1/2 z-[90] grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border border-line bg-surface p-6 text-ink shadow-2xl"
      >
        <span class="grid size-10 place-items-center rounded-xl bg-warn-soft text-warn">
          <AlertTriangle :size="20" />
        </span>
        <AlertDialogTitle class="text-lg font-semibold">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="text-sm leading-6 text-muted">{{
          detail
        }}</AlertDialogDescription>
        <div class="mt-1 flex justify-end gap-2 text-sm">
          <AlertDialogCancel
            class="rounded-lg border border-line bg-surface px-4 py-2 text-muted hover:bg-soft"
            @click.prevent="cancel"
          >
            取消
          </AlertDialogCancel>
          <button
            type="button"
            class="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-ink hover:opacity-90"
            @click="accept"
          >
            {{ confirmText }}
          </button>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
