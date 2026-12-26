<script setup lang="ts">
import { ChevronDown, ChevronRight, FileCode2, Folder } from "@lucide/vue";
import { computed } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import type { ContextAction } from "@/components/base/contextMenu";
import { fileTreeRows } from "@/lib/fileTree";

const props = defineProps<{
  paths: readonly string[];
  expand?: boolean;
  flat?: boolean;
  fileMenu?: (path: string) => readonly ContextAction[];
}>();
const opened = defineModel<Set<string>>("opened", { required: true });
const emit = defineEmits<{ open: [path: string] }>();
const rows = computed(() =>
  props.flat
    ? [...new Set(props.paths)]
        .sort()
        .map((path) => ({ path, label: path, depth: 0, folder: false }))
    : fileTreeRows(props.paths, opened.value, props.expand),
);
function visit(path: string, folder: boolean) {
  if (!folder) {
    emit("open", path);
    return;
  }
  const next = new Set(opened.value);
  if (next.has(path)) next.delete(path);
  else next.add(path);
  opened.value = next;
}
</script>

<template>
  <ul>
    <li v-for="row in rows" :key="`${row.folder ? 'dir' : 'file'}:${row.path}`">
      <AppContextMenu label="文件操作" :items="row.folder ? [] : (fileMenu?.(row.path) ?? [])">
        <button
          type="button"
          class="flex min-h-8 w-full items-center gap-2 rounded-lg py-1.5 pr-2 text-left hover:bg-paper focus-visible:bg-accent-soft"
          :style="{ paddingLeft: `calc(min(${row.depth * 16}px, 23cqw) + 0.5rem)` }"
          :disabled="row.folder && expand"
          :aria-expanded="row.folder ? opened.has(row.path) || expand : undefined"
          :title="row.path"
          @click="visit(row.path, row.folder)"
        >
          <component
            v-if="row.folder"
            :is="opened.has(row.path) || expand ? ChevronDown : ChevronRight"
            :size="13"
            class="shrink-0"
          />
          <component
            :is="row.folder ? Folder : FileCode2"
            :size="15"
            :class="row.folder ? 'shrink-0 text-accent' : 'ml-5 shrink-0 text-ink-soft'"
          />
          <span class="min-w-0 flex-1">
            <span class="block truncate font-mono text-[13px]">{{ row.label }}</span>
            <slot v-if="!row.folder" name="subtitle" :path="row.path" />
          </span>
          <slot v-if="!row.folder" name="suffix" :path="row.path" />
        </button>
      </AppContextMenu>
    </li>
  </ul>
</template>
