<script setup lang="ts">
import { Trash2, Unlink } from "@lucide/vue";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuTrigger,
} from "reka-ui";
import { computed, inject, ref } from "vue";
import type { ArtifactView } from "@/types/workbench";
import { requestStudioRemoval, studioRemovalMode } from "./studioResourceManagement";

const props = defineProps<{ artifact?: ArtifactView | null }>();
const request = inject(requestStudioRemoval, undefined);
const mode = computed(() => studioRemovalMode(props.artifact));
const open = ref(false);

function select() {
  if (props.artifact) request?.(props.artifact);
}
</script>

<template>
  <ContextMenuRoot v-if="request && mode" v-model:open="open">
    <ContextMenuTrigger
      as-child
      @keydown.shift.f10.prevent="open = true"
      @keydown.context-menu.prevent="open = true"
      ><slot /></ContextMenuTrigger
    >
    <ContextMenuPortal>
      <ContextMenuContent
        :collision-padding="12"
        class="z-[900] min-w-36 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg"
      >
        <ContextMenuItem
          class="flex min-h-8 items-center gap-2 rounded-lg px-2 text-ochre outline-none data-highlighted:bg-ochre/10"
          data-studio-remove-menu-item
          @select="select"
        >
          <component :is="mode === 'missing' ? Unlink : Trash2" :size="14" aria-hidden="true" />
          {{ mode === "missing" ? "清理缺失登记…" : "移至回收站…" }}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
  <slot v-else />
</template>
