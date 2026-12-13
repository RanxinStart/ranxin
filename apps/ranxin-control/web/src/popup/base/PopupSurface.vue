<script setup lang="ts">
import { usePopupAll } from "@stardev/fn-component-gen";
import {
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
  DialogContent,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from "reka-ui";
import { computed, onBeforeUnmount, onMounted, ref, type VNode } from "vue";

const props = defineProps<{
  signal: AbortSignal;
  trigger: HTMLElement | null;
  options: {
    title: string;
    description?: string;
    contentClass?: string;
    busy?: boolean;
    alert?: boolean;
    labelsInBody?: boolean;
  };
  renderBody: () => VNode[] | undefined;
}>();

const { visible, close } = usePopupAll();
const settled = ref(false);
const open = computed(() => visible.value && !settled.value);
const parts = computed(() =>
  props.options.alert
    ? {
        root: AlertDialogRoot,
        portal: AlertDialogPortal,
        overlay: AlertDialogOverlay,
        content: AlertDialogContent,
        title: AlertDialogTitle,
        description: AlertDialogDescription,
      }
    : {
        root: DialogRoot,
        portal: DialogPortal,
        overlay: DialogOverlay,
        content: DialogContent,
        title: DialogTitle,
        description: DialogDescription,
      },
);

function cancel() {
  if (settled.value) return;
  settled.value = true;
  close("cancel");
}

function onOpenChange(next: boolean) {
  if (!next && !props.options.busy) cancel();
}

function preventWhileBusy(event: Event) {
  if (props.options.busy) event.preventDefault();
}

function restoreFocus(event: Event) {
  if (props.trigger?.isConnected) {
    event.preventDefault();
    props.trigger.focus();
  }
}

onMounted(() => {
  if (props.signal.aborted) cancel();
  else props.signal.addEventListener("abort", cancel, { once: true });
});
onBeforeUnmount(() => props.signal.removeEventListener("abort", cancel));
</script>

<template>
  <component :is="parts.root" :open="open" @update:open="onOpenChange">
    <component :is="parts.portal">
      <component
        :is="parts.overlay"
        class="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm data-[state=open]:animate-popup-fade-in data-[state=closed]:animate-popup-fade-out"
      />
      <component
        :is="parts.content"
        class="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2rem)] -translate-1/2 flex-col overflow-hidden focus:outline-none data-[state=open]:animate-popup-rise-in data-[state=closed]:animate-popup-rise-out"
        :class="
          options.contentClass ||
          'w-[calc(100vw-2rem)] max-w-2xl rounded-xl border border-rx-border bg-rx-panel shadow-panel'
        "
        @escape-key-down="preventWhileBusy"
        @interact-outside="preventWhileBusy"
        @close-auto-focus="restoreFocus"
      >
        <component v-if="!options.labelsInBody" :is="parts.title" class="sr-only">{{
          options.title
        }}</component>
        <component v-if="!options.labelsInBody" :is="parts.description" class="sr-only">{{
          options.description || options.title
        }}</component>
        <component :is="renderBody" />
      </component>
    </component>
  </component>
</template>
