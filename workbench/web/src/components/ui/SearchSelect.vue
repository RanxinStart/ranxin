<script setup lang="ts" generic="T extends string | number">
import { Check, ChevronDown, Folder, Layers2, Search } from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, nextTick, ref, useId, watch } from "vue";

defineOptions({ inheritAttrs: false });
const props = defineProps<{
  modelValue?: T | null;
  options: readonly {
    value: T;
    label: string;
    disabled?: boolean;
    keywords?: string;
    description?: string;
    group?: string;
  }[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  size?: "compact";
  appearance?: "project";
  split?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [value: T]; change: [value: T] }>();
const opened = ref(false),
  query = ref(""),
  cursor = ref(-1);
const input = ref<HTMLInputElement>();
const id = useId();
const selected = computed(() => props.options.find((o) => o.value === props.modelValue));
const filtered = computed(() => {
  const terms = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return props.options.filter((o) => {
    if (!terms.length) return true;
    const text = [o.label, o.value, o.keywords, o.description, o.group]
      .join(" ")
      .toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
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
watch(query, (text) => {
  if (!opened.value) return;
  const selectedIndex = text.trim()
    ? -1
    : filtered.value.findIndex((o) => o.value === props.modelValue && !o.disabled);
  highlight(selectedIndex >= 0 ? selectedIndex : (enabled.value[0] ?? -1));
});
watch(
  () => props.disabled,
  (d) => {
    if (d) opened.value = false;
  },
);
</script>
<template>
  <PopoverRoot v-model:open="opened">
    <div
      v-if="split"
      v-bind="$attrs"
      class="inline-flex min-w-0 max-w-full items-center text-xs text-ink"
    >
      <button
        type="button"
        class="h-6 min-w-0 truncate rounded-l-lg px-1.5 text-left hover:bg-accent-soft disabled:opacity-50"
        :disabled="disabled || !selected || selected.disabled"
        :title="selected?.label"
        :aria-label="'应用当前' + (ariaLabel || '选项') + '：' + (selected?.label ?? '')"
        @click="selected && emit('change', selected.value)"
      >
        {{ selected?.label ?? placeholder ?? "请选择" }}
      </button>
      <PopoverTrigger as-child>
        <button
          type="button"
          class="grid h-6 w-6 shrink-0 place-items-center rounded-r-lg hover:bg-accent-soft disabled:opacity-50"
          :disabled="disabled"
          :aria-label="'选择' + (ariaLabel || '选项')"
        >
          <ChevronDown :size="14" class="text-ink-soft" />
        </button>
      </PopoverTrigger>
    </div>
    <PopoverTrigger v-else as-child>
      <button
        type="button"
        v-bind="$attrs"
        :aria-label="ariaLabel || placeholder"
        :title="selected?.label"
        :disabled="disabled"
        class="inline-flex min-w-0 max-w-full items-center justify-between rounded-lg border text-left text-ink disabled:cursor-not-allowed disabled:opacity-50"
        :class="
          appearance === 'project'
            ? 'h-6 gap-1.5 rounded-md border-line/70 bg-paper/55 px-2 text-xs font-medium hover:border-accent/40 hover:bg-accent-soft data-[state=open]:border-accent/45'
            : size === 'compact'
              ? 'h-6 gap-1 border-transparent px-1.5 text-xs hover:bg-accent-soft'
              : 'min-h-9 gap-2 border-line bg-surface px-3 py-1.5 text-[13px] hover:border-accent/50'
        "
        @keydown.down.prevent="opened = true"
        @keydown.up.prevent="opened = true"
      >
        <component
          v-if="appearance === 'project'"
          :is="selected?.value ? Folder : Layers2"
          :size="13"
          class="shrink-0 text-accent"
          aria-hidden="true"
        />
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
        class="z-[1100] flex max-w-[calc(100vw-20px)] flex-col overflow-hidden rounded-xl border border-line bg-surface text-ink shadow-xl shadow-black/15"
        :class="
          appearance === 'project'
            ? 'max-h-[min(28rem,var(--reka-popover-content-available-height))] w-[22rem]'
            : 'max-h-[min(22rem,var(--reka-popover-content-available-height))] w-[max(14rem,var(--reka-popover-trigger-width))]'
        "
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
            :placeholder="appearance === 'project' ? '搜项目名、目录或分类…' : '搜索选项…'"
            class="min-w-0 flex-1 bg-transparent py-1 text-[13px] text-ink outline-none"
            @keydown="keyboard"
          >
        </div>
        <div
          :id="id"
          role="listbox"
          :aria-label="ariaLabel || placeholder || '选项'"
          class="min-h-0 overflow-y-auto overscroll-contain p-1"
          :class="{ 'project-options px-1.5': appearance === 'project' }"
        >
          <template v-for="(item, i) in filtered" :key="item.value">
            <div
              v-if="item.group && item.group !== filtered[i - 1]?.group"
              role="presentation"
              class="px-2.5 pt-2 pb-1 text-[10px] font-medium tracking-wide text-ink-soft"
            >
              {{ item.group }}
            </div>
            <button
              :id="id + '-' + i"
              type="button"
              role="option"
              tabindex="-1"
              :aria-selected="modelValue === item.value"
              :disabled="item.disabled"
              :title="item.label"
              class="flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] disabled:opacity-40"
              :class="
                appearance === 'project'
                  ? [
                      'min-h-10 py-1',
                      modelValue === item.value ? 'bg-accent-soft font-semibold text-accent' : '',
                      cursor === i ? 'ring-1 ring-inset ring-accent/40' : '',
                    ]
                  : cursor === i
                    ? 'bg-accent-soft text-accent'
                    : 'hover:bg-paper'
              "
              @pointermove="!item.disabled && (cursor = i)"
              @click="choose(i)"
            >
              <span class="min-w-0 flex-1">
                <span :class="appearance === 'project' ? 'block truncate' : 'break-all'">{{
                  item.label
                }}</span>
                <span
                  v-if="item.description"
                  class="block truncate font-mono text-[10px] font-normal text-ink-soft"
                  >{{
                    item.description
                  }}</span
                >
              </span>
              <Check v-if="item.value === modelValue" :size="15" class="shrink-0 text-accent" />
            </button>
          </template>
          <p v-if="!filtered.length" class="px-2 py-4 text-center text-xs text-ink-soft">
            没有匹配的选项
          </p>
        </div>
        <div
          v-if="appearance === 'project'"
          class="flex shrink-0 justify-between gap-2 border-t border-line px-3 py-1.5 text-[10px] text-ink-soft"
        >
          <span>{{ filtered.length }} 个选项</span><span>↑↓ 选择 · Enter 确认</span>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.project-options {
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, currentColor 22%, transparent) transparent;
}
</style>
