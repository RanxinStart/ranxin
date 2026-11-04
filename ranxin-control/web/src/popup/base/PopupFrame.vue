<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { onBeforeUnmount, useSlots, watch } from "vue";
import { useRoute } from "vue-router";
import PopupSurface from "./PopupSurface.vue";

const options = defineProps<{
  title: string;
  description?: string;
  contentClass?: string;
  busy?: boolean;
  alert?: boolean;
  labelsInBody?: boolean;
}>();
const open = defineModel<boolean>({ required: true });
const slots = useSlots();
const route = useRoute();
let current: AbortController | undefined;

function abortCurrent() {
  const active = current;
  current = undefined;
  active?.abort();
}

function dismiss() {
  abortCurrent();
  if (open.value) open.value = false;
}

watch(() => route.fullPath, dismiss);
onBeforeUnmount(abortCurrent);

watch(
  open,
  async (requested) => {
    if (!requested) {
      dismiss();
      return;
    }
    if (current) return;
    const controller = new AbortController();
    current = controller;
    const trigger = document.activeElement;

    const props = {
      options,
      trigger: trigger instanceof HTMLElement ? trigger : null,
      signal: controller.signal,
      renderBody: () => slots.default?.(),
    } satisfies InstanceType<typeof PopupSurface>["$props"];

    try {
      await useFunctionComponent({ component: PopupSurface, props });
    } catch (reason) {
      if (reason !== "cancel" && reason !== "back") throw reason;
    } finally {
      if (current === controller) dismiss();
    }
  },
  { immediate: true },
);
</script>

<template>
  <span hidden />
</template>
