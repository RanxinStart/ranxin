<script setup lang="ts">
import { usePopupAll } from "@stardev/fn-component-gen";
import {
  AlertDialogAction,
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
      <AlertDialogOverlay class="fixed inset-0 bg-ink/45" />
      <AlertDialogContent
        class="fixed left-1/2 top-1/2 grid w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-white p-6 shadow-xl"
      >
        <AlertDialogTitle class="text-xl font-semibold">{{ title }}</AlertDialogTitle>
        <AlertDialogDescription class="text-sm leading-6 text-copy">{{
          detail
        }}</AlertDialogDescription>
        <div class="flex justify-end gap-2">
          <AlertDialogCancel class="rounded-lg border border-line px-4 py-2" @click.prevent="cancel"
            >取消</AlertDialogCancel
          >
          <AlertDialogAction
            class="rounded-lg bg-moss px-4 py-2 font-medium text-white"
            @click.prevent="accept"
          >
            {{ confirmText }}
          </AlertDialogAction>
        </div>
      </AlertDialogContent>
    </AlertDialogPortal>
  </AlertDialogRoot>
</template>
