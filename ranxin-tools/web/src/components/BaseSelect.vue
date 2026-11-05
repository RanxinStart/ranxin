<script setup lang="ts">
import { ChevronDown, X } from "@lucide/vue";

interface SelectOption {
  value: string | number | null;
  label: string;
  disabled?: boolean;
}

const props = withDefaults(
  defineProps<{
    modelValue: string | number | null;
    options: SelectOption[];
    placeholder?: string;
    clearable?: boolean;
    disabled?: boolean;
  }>(),
  {
    placeholder: "请选择",
    clearable: false,
    disabled: false,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: string | number | null): void;
  (e: "clear"): void;
}>();

function handleChange(event: Event) {
  const target = event.target as HTMLSelectElement;
  const value = target.value;
  if (value === "" || value === "__placeholder__") {
    emit("update:modelValue", null);
    return;
  }
  emit("update:modelValue", value);
}

function clearValue(event: MouseEvent) {
  event.stopPropagation();
  emit("update:modelValue", null);
  emit("clear");
}

function isSelected(value: string | number | null): boolean {
  if (props.modelValue === null || props.modelValue === undefined || props.modelValue === "") {
    return value === null || value === undefined || value === "";
  }
  return String(props.modelValue) === String(value);
}
</script>

<template>
  <div class="relative group">
    <select
      :value="modelValue === null || modelValue === undefined ? '' : String(modelValue)"
      :disabled="disabled"
      @change="handleChange"
      class="w-full appearance-none bg-[rgba(232,230,240,0.04)] border border-gold-line rounded-[3px] px-4 py-3 pr-10 text-moon focus:bg-[rgba(232,230,240,0.07)] focus:border-gold/50 focus:ring-1 focus:ring-gold/25 outline-none transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      :class="{
        'pr-16': clearable && modelValue !== null && modelValue !== undefined && modelValue !== '',
      }"
    >
      <option
        value=""
        :selected="modelValue === null || modelValue === undefined || modelValue === ''"
      >
        {{ placeholder }}
      </option>
      <option
        v-for="option in options"
        :key="String(option.value)"
        :value="option.value === null || option.value === undefined ? '' : String(option.value)"
        :disabled="option.disabled"
        :selected="isSelected(option.value)"
      >
        {{ option.label }}
      </option>
    </select>

    <!-- 自定义箭头 -->
    <div
      class="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-moon-mute transition-colors group-hover:text-moon-dim"
    >
      <ChevronDown class="w-5 h-5" />
    </div>

    <!-- 清除按钮 -->
    <button
      v-if="clearable && modelValue !== null && modelValue !== undefined && modelValue !== ''"
      type="button"
      @click="clearValue"
      class="absolute right-9 top-1/2 -translate-y-1/2 p-1 hover:bg-moon/10 rounded-full text-moon-mute hover:text-moon-dim transition-colors"
    >
      <X class="w-3.5 h-3.5" />
    </button>
  </div>
</template>
