<script setup lang="ts">
import { ref } from "vue";
import type { TreeNode } from "./types";

const props = withDefaults(
  defineProps<{
    node: TreeNode;
    depth?: number;
    selectedPointer?: string;
  }>(),
  { depth: 0, selectedPointer: "" },
);

const emit = defineEmits<(e: "select", pointer: string, node: TreeNode) => void>();

const expanded = ref(props.depth < 2);
const hasChildren = () => Boolean(props.node.children?.length);

const kindStyle: Record<string, string> = {
  object: "bg-sky/15 text-sky",
  array: "bg-sky/12 text-sky",
  string: "bg-emerald-500/15 text-emerald-700",
  number: "bg-amber-500/15 text-amber-700",
  bool: "bg-fuchsia-500/15 text-fuchsia-700",
  null: "bg-ink/10 text-ink-dim",
};
</script>

<template>
  <div class="select-none">
    <div
      class="group flex items-center gap-1.5 rounded-[2px] px-1.5 py-1 transition-colors"
      :class="selectedPointer === node.pointer ? 'bg-sky/10 ring-1 ring-sky/25' : 'hover:bg-ink/5'"
      :style="{ paddingLeft: `${depth * 14 + 6}px` }"
    >
      <button
        v-if="hasChildren()"
        class="flex h-4 w-4 items-center justify-center rounded text-ink-mute hover:text-ink-dim"
        type="button"
        @click.stop="expanded = !expanded"
      >
        <span class="text-[10px]">{{ expanded ? "▾" : "▸" }}</span>
      </button>
      <span v-else class="inline-block w-4" />
      <button
        class="flex min-w-0 flex-1 items-center gap-2 text-left"
        type="button"
        @click="emit('select', node.pointer, node)"
      >
        <span class="truncate text-[13px] font-medium text-ink">{{ node.name }}</span>
        <span
          class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase"
          :class="kindStyle[node.kind] || 'bg-ink/10 text-ink-dim'"
        >
          {{ node.kind }}
        </span>
        <span v-if="node.preview" class="truncate font-mono text-[11px] text-ink-mute">
          {{ node.preview }}
        </span>
      </button>
    </div>
    <div v-if="expanded && hasChildren()">
      <StructureTree
        v-for="child in node.children"
        :key="child.pointer"
        :node="child"
        :depth="depth + 1"
        :selected-pointer="selectedPointer"
        @select="(pointer, item) => emit('select', pointer, item)"
      />
    </div>
  </div>
</template>
