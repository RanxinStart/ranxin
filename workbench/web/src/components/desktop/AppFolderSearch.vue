<script setup lang="ts">
import { Search, X } from "@lucide/vue";
import { ref } from "vue";

defineProps<{ label: string; placeholder: string; count?: string }>();
const query = defineModel<string>({ required: true });
const emit = defineEmits<{ keydown: [event: KeyboardEvent] }>();
const field = ref<HTMLInputElement>();
</script>

<template>
  <div
    class="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full bg-ink/7 px-3 text-ink-soft focus-within:ring-2 focus-within:ring-accent"
  >
    <Search :size="15" class="shrink-0" aria-hidden="true" />
    <input
      ref="field"
      v-model="query"
      data-app-folder-search
      type="search"
      :aria-label="label"
      :placeholder="placeholder"
      class="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none [&::-webkit-search-cancel-button]:hidden"
      @keydown="emit('keydown', $event)"
    >
    <span v-if="count" role="status" class="shrink-0 text-[11px] tabular-nums">{{ count }}</span>
    <button
      v-if="query"
      type="button"
      class="-mr-1 grid size-6 shrink-0 place-items-center rounded-full hover:bg-surface/60 hover:text-ink"
      aria-label="清除搜索"
      title="清除搜索"
      @click="
        query = '';
        field?.focus({ preventScroll: true });
      "
    >
      <X :size="13" aria-hidden="true" />
    </button>
  </div>
</template>
