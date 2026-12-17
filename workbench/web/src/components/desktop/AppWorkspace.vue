<script setup lang="ts">
withDefaults(defineProps<{ label: string; scroll?: boolean }>(), { scroll: true });
</script>

<template>
  <section
    :aria-label="label"
    data-app-workspace
    class="@container/app flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-surface"
  >
    <header
      v-if="$slots.toolbar"
      class="flex min-h-10 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-paper/80 px-2 py-1.5 @min-[640px]/app:px-3"
      data-app-toolbar
    >
      <slot name="toolbar" />
    </header>
    <div
      class="min-h-0 min-w-0 flex-1"
      :class="scroll ? 'overflow-auto overscroll-contain' : 'overflow-hidden'"
      data-app-content
    >
      <slot />
    </div>
    <footer
      v-if="$slots.status"
      class="flex min-h-7 shrink-0 flex-wrap items-center gap-x-3 border-t border-line bg-paper/80 px-2 py-1 text-xs text-ink-soft @min-[640px]/app:px-3"
      data-app-status
    >
      <slot name="status" />
    </footer>
  </section>
</template>
