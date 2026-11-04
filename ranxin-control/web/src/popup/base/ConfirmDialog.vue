<script setup lang="ts">
import { AlertDialogCancel, AlertDialogDescription, AlertDialogTitle } from "reka-ui";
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
    content-class="w-[calc(100vw-2rem)] max-w-md rounded-xl border border-rx-border bg-rx-panel shadow-2xl"
    alert
    labels-in-body
  >
    <div class="px-5 py-4 border-b border-rx-border">
      <AlertDialogTitle class="text-base font-semibold text-rx-text">{{
        props.title
      }}</AlertDialogTitle>
    </div>
    <AlertDialogDescription class="px-5 py-4 text-sm text-rx-text-secondary">{{
      props.message
    }}</AlertDialogDescription>
    <div class="flex justify-end gap-3 px-5 py-4 border-t border-rx-border">
      <AlertDialogCancel as-child>
        <button
          type="button"
          class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5 disabled:opacity-50"
          :disabled="props.loading"
        >
          {{ props.cancelText }}
        </button>
      </AlertDialogCancel>
      <button
        type="button"
        class="px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
        :class="
          props.danger
            ? 'bg-rx-danger hover:bg-rx-danger/90 text-white'
            : 'bg-rx-primary hover:bg-rx-primary-hover text-white'
        "
        :disabled="props.loading"
        @click="emit('confirm')"
      >
        {{ props.loading ? "处理中..." : props.confirmText }}
      </button>
    </div>
  </PopupFrame>
</template>
