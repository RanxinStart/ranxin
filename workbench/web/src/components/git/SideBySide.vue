<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ lines: string[] }>();
type Pair = { left?: string; right?: string; heading?: string; changed?: boolean };
const pairs = computed(() => {
  const result: Pair[] = [];
  let removed: string[] = [],
    added: string[] = [];
  function flush() {
    for (let i = 0; i < Math.max(removed.length, added.length); i++)
      result.push({ left: removed[i], right: added[i], changed: true });
    removed = [];
    added = [];
  }
  let inHunk = !props.lines[0]?.startsWith("diff --git");
  for (const line of props.lines) {
    if (line.startsWith("@@")) {
      inHunk = true;
      flush();
      result.push({ heading: line });
      continue;
    }
    if (inHunk && line.startsWith("-")) {
      removed.push(line);
      continue;
    }
    if (inHunk && line.startsWith("+")) {
      added.push(line);
      continue;
    }
    flush();
    if (!inHunk || line.startsWith("\\")) result.push({ heading: line });
    else result.push({ left: line, right: line });
  }
  flush();
  return result;
});
</script>
<template>
  <div class="overflow-auto font-mono text-xs leading-6">
    <div class="sticky top-0 grid grid-cols-2 bg-paper-deep font-sans text-ink-soft">
      <span class="px-3 py-1">变更前</span><span class="px-3 py-1">变更后</span>
    </div>
    <div v-for="(pair, i) in pairs" :key="i" class="grid grid-cols-2 break-all whitespace-pre-wrap">
      <div v-if="pair.heading !== undefined" class="col-span-2 bg-accent-soft px-3 text-accent">
        {{ pair.heading }}
      </div>
      <template v-else>
        <div
          class="border-r border-line px-3"
          :class="{ 'bg-red-500/10': pair.changed && pair.left }"
        >
          {{ pair.left || " " }}
        </div>
        <div class="px-3" :class="{ 'bg-emerald-500/10': pair.changed && pair.right }">
          {{ pair.right || " " }}
        </div>
      </template>
    </div>
  </div>
</template>
