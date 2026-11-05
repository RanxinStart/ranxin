<script setup lang="ts">
import { AlertDialogCancel, AlertDialogDescription, AlertDialogTitle } from "reka-ui";
import AppButton from "@/components/base/AppButton.vue";
import PopupFrame from "./PopupFrame.vue";

const open = defineModel<boolean>({ default: false });
const props = withDefaults(
  defineProps<{
    title?: string;
    message?: string;
    confirmText?: string;
    cancelText?: string;
    danger?: boolean;
    loading?: boolean;
  }>(),
  {
    title: "确认操作",
    message: "",
    confirmText: "确认",
    cancelText: "取消",
    danger: false,
    loading: false,
  },
);
const emit = defineEmits<{ confirm: [] }>();
</script>

<template>
  <PopupFrame
    v-model="open"
    :title="props.title"
    :description="props.message"
    :busy="props.loading"
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-panel"
    alert
    labels-in-body
  >
    <div class="shrink-0 border-b border-rx-border px-5 py-4">
      <AlertDialogTitle class="text-base font-semibold text-rx-text">{{
        props.title
      }}</AlertDialogTitle>
    </div>
    <AlertDialogDescription
      class="min-h-0 flex-auto overflow-y-auto px-5 py-4 text-sm text-rx-text-secondary"
      >{{
        props.message
      }}</AlertDialogDescription
    >
    <div class="flex shrink-0 justify-end gap-3 border-t border-rx-border px-5 py-4">
      <AlertDialogCancel as-child>
        <AppButton :disabled="props.loading">{{ props.cancelText }}</AppButton>
      </AlertDialogCancel>
      <AppButton
        :variant="props.danger ? 'danger' : 'primary'"
        :disabled="props.loading"
        @click="emit('confirm')"
      >
        {{ props.loading ? "处理中..." : props.confirmText }}
      </AppButton>
    </div>
  </PopupFrame>
</template>
