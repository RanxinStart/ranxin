<script setup lang="ts" generic="Value extends string">
import { Check, ChevronDown } from "@lucide/vue";
import {
  SelectContent,
  SelectIcon,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectValue,
  SelectViewport,
} from "reka-ui";

const props = defineProps<{
  label: string;
  options: readonly { value: Value; label: string }[];
  disabled?: boolean;
}>();
const model = defineModel<Value>({ required: true });
function select(value: unknown) {
  const option = props.options.find((item) => item.value === value);
  if (option) model.value = option.value;
}
</script>

<template>
  <SelectRoot :model-value="model" :disabled="disabled" @update:model-value="select">
    <SelectTrigger
      :aria-label="label"
      class="inline-flex min-h-7 min-w-0 max-w-full items-center gap-2 rounded-md border border-line bg-surface px-2 py-1 text-xs text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
    >
      <SelectValue class="min-w-0 flex-1 truncate text-left" />
      <SelectIcon as-child
        ><ChevronDown :size="13" class="shrink-0 text-ink-soft" aria-hidden="true" /></SelectIcon
      >
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        position="popper"
        align="start"
        :side-offset="4"
        :collision-padding="12"
        class="z-[900] max-h-[var(--reka-select-content-available-height)] min-w-[var(--reka-select-trigger-width)] max-w-[var(--reka-select-content-available-width)] overflow-hidden rounded-lg border border-line bg-surface text-xs text-ink shadow-lg outline-none"
      >
        <SelectViewport
          class="max-h-[var(--reka-select-content-available-height)] overflow-y-auto overscroll-contain p-1"
        >
          <SelectItem
            v-for="option in options"
            :key="option.value"
            :value="option.value"
            class="relative flex min-h-7 cursor-default items-center rounded-md py-1 pr-2 pl-7 outline-none data-highlighted:bg-accent-soft data-highlighted:text-ink"
          >
            <SelectItemIndicator class="absolute left-2 text-accent">
              <Check :size="13" aria-hidden="true" />
            </SelectItemIndicator>
            <SelectItemText class="break-words">{{ option.label }}</SelectItemText>
          </SelectItem>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
