<script setup lang="ts" generic="T extends string | number">
import { Check, ChevronDown, Search } from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, nextTick, ref, useId, watch } from "vue";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  modelValue?: T | null;
  options: readonly { value: T; label: string; disabled?: boolean; keywords?: string }[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  size?: "compact";
}>();
const emit = defineEmits<{ "update:modelValue": [value: T]; change: [value: T] }>();
const opened = ref(false),
  query = ref(""),
  cursor = ref(-1);
const input = ref<HTMLInputElement>();
const id = useId();
const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
const filtered = computed(() => {
  const q = query.value.trim().toLocaleLowerCase();
  return props.options.filter(
    (o) => !q || [o.label, String(o.value), o.keywords].join(" ").toLocaleLowerCase().includes(q),
  );
});
const enabled = computed(() => filtered.value.flatMap((o, i) => (o.disabled ? [] : [i])));
function highlight(index: number) {
  cursor.value = index;
  void nextTick(() =>
    document.getElementById(id + "-" + index)?.scrollIntoView({ block: "nearest" }),
  );
}
function move(delta: number) {
  const indexes = enabled.value;
  const offset = indexes.indexOf(cursor.value);
  if (indexes.length) highlight(indexes[(offset + delta + indexes.length) % indexes.length] ?? -1);
}
function choose(index: number) {
  const option = filtered.value[index];
  if (!option || option.disabled || props.disabled) return;
  emit("update:modelValue", option.value);
  emit("change", option.value);
  opened.value = false;
}
function keyboard(event: KeyboardEvent) {
  if (event.isComposing) return;
  if (event.key === "Escape") {
    opened.value = false;
    event.stopPropagation();
    event.preventDefault();
    return;
  }
  switch (event.key) {
    case "ArrowDown":
      move(1);
      break;
    case "ArrowUp":
      move(-1);
      break;
    case "Enter":
      choose(cursor.value);
      break;
    case "Home":
      highlight(enabled.value[0] ?? -1);
      break;
    case "End":
      highlight(enabled.value.at(-1) ?? -1);
      break;
    default:
      return;
  }
  event.preventDefault();
  event.stopPropagation();
}
function focusSearch(event: Event) {
  event.preventDefault();
  input.value?.focus();
  highlight(cursor.value);
}
watch(opened, (open) => {
  query.value = "";
  if (open) {
    const pos = props.options.findIndex((o) => o.value === props.modelValue && !o.disabled);
    cursor.value = pos >= 0 ? pos : (enabled.value[0] ?? -1);
  }
});
watch(query, () => highlight(enabled.value[0] ?? -1));
watch(
  () => props.disabled,
  (d) => {
    if (d) opened.value = false;
  },
);
</script>
<template>
  <PopoverRoot v-model:open="opened">
    <PopoverTrigger as-child>
      <button
        type="button"
        v-bind="$attrs"
        :aria-label="ariaLabel || placeholder"
        :title="selected?.label"
        :disabled="disabled"
        class="inline-flex min-w-0 max-w-full items-center justify-between rounded-lg border text-left text-ink disabled:cursor-not-allowed disabled:opacity-50"
        :class="
          size === 'compact'
            ? 'h-6 gap-1 border-transparent px-1.5 text-xs hover:bg-accent-soft'
            : 'min-h-9 gap-2 border-line bg-surface px-3 py-1.5 text-[13px] hover:border-accent/50'
        "
        @keydown.down.prevent="opened = true"
        @keydown.up.prevent="opened = true"
      >
        <span class="truncate" :class="{ 'text-ink-soft': !selected }">{{
          selected?.label ?? placeholder ?? "请选择"
        }}</span><ChevronDown class="shrink-0 text-ink-soft" :size="14" />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="start"
        :side-offset="5"
        :collision-padding="10"
        class="z-[1100] flex max-h-[min(22rem,var(--reka-popover-content-available-height))] w-[max(14rem,var(--reka-popover-trigger-width))] max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-xl shadow-black/15"
        @open-auto-focus="focusSearch"
      >
        <div class="flex shrink-0 items-center gap-2 border-b border-line px-3 py-2 text-ink-soft">
          <Search :size="15" class="shrink-0" />
          <input
            ref="input"
            v-model="query"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            :aria-controls="id"
            :aria-activedescendant="cursor >= 0 ? id + '-' + cursor : undefined"
            :aria-label="'搜索' + (ariaLabel ?? placeholder ?? '选项')"
            placeholder="搜索选项…"
            class="min-w-0 flex-1 bg-transparent py-1 text-[13px] text-ink outline-none"
            @keydown="keyboard"
          >
        </div>
        <div
          :id="id"
          role="listbox"
          :aria-label="ariaLabel || placeholder || '选项'"
          class="min-h-0 overflow-y-auto overscroll-contain p-1"
        >
          <button
            v-for="(item, i) in filtered"
            :id="id + '-' + i"
            :key="item.value"
            type="button"
            role="option"
            tabindex="-1"
            :aria-selected="modelValue === item.value"
            :disabled="item.disabled"
            :title="item.label"
            class="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] disabled:opacity-40"
            :class="cursor === i ? 'bg-accent-soft text-accent' : 'hover:bg-paper'"
            @pointermove="!item.disabled && (cursor = i)"
            @click="choose(i)"
          >
            <span class="min-w-0 flex-1 break-all">{{ item.label }}</span>
            <Check v-if="item.value === modelValue" :size="15" class="shrink-0 text-accent" />
          </button>
          <p v-if="!filtered.length" class="px-2 py-4 text-center text-xs text-ink-soft">
            没有匹配的选项
          </p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
