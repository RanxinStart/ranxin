<script setup lang="ts">
import { Archive } from "@lucide/vue";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
} from "reka-ui";
import { ref } from "vue";

defineProps<{ actionLabel?: string; disabled?: boolean }>();
defineEmits<{ select: [] }>();
const open = ref(false);
</script>

<template>
  <ContextMenuRoot v-if="actionLabel" v-model:open="open">
    <ContextMenuTrigger
      as-child
      aria-haspopup="menu"
      :aria-expanded="open"
      @keydown.shift.f10.prevent="open = true"
      @keydown.context-menu.prevent="open = true"
    >
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        class="z-[900] min-w-36 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg"
        :collision-padding="12"
      >
        <ContextMenuItem
          :disabled="disabled"
          class="flex min-h-8 items-center gap-2 rounded-lg px-2 outline-none data-disabled:opacity-40 data-highlighted:bg-accent-soft data-highlighted:text-accent"
          @select="$emit('select')"
        >
          <Archive :size="14" aria-hidden="true" />
          {{ actionLabel }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
  <slot v-else />
</template>
