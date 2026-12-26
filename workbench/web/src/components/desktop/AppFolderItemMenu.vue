<script setup lang="ts">
import { Archive } from "@lucide/vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";

defineProps<{ actionLabel?: string; disabled?: boolean }>();
const emit = defineEmits<{ select: [] }>();
</script>

<template>
  <AppContextMenu
    label="创作项目操作"
    :items="
      actionLabel
        ? [
            {
              id: 'archive',
              label: actionLabel,
              icon: Archive,
              disabled,
              select: () => emit('select'),
            },
          ]
        : []
    "
  >
    <slot />
  </AppContextMenu>
</template>
