<script setup lang="ts">
import { FileCode2, ListTree } from "@lucide/vue";
import type { DocHeading } from "@/lib/markdown";

defineProps<{ headings: DocHeading[]; resources: string[] }>();
const emit = defineEmits<{ navigate: [id: string] }>();
</script>

<template>
  <aside class="min-w-0 space-y-4 lg:sticky lg:top-0 lg:self-start" aria-label="文档导航与配套文件">
    <nav class="rounded-xl border border-line bg-surface p-3.5" aria-label="SKILL.md 章节导航">
      <p class="flex items-center gap-1.5 text-xs font-semibold text-ink">
        <ListTree :size="14" class="text-accent" />
        文档目录
      </p>
      <ul
        v-if="headings.length"
        class="mt-2.5 max-h-64 space-y-0.5 overflow-y-auto border-l border-line pl-2.5"
      >
        <li v-for="item in headings.filter((h) => h.level <= 4)" :key="item.id">
          <button
            type="button"
            class="w-full rounded py-1 text-left text-xs leading-4 text-muted transition-colors hover:text-accent"
            :class="item.level === 3 ? 'font-medium text-ink' : 'pl-2'"
            :title="item.text"
            @click="emit('navigate', item.id)"
          >
            <span class="line-clamp-2">{{ item.text }}</span>
          </button>
        </li>
      </ul>
      <p v-else class="mt-2 text-xs text-muted">正文未包含章节标题</p>
    </nav>

    <section class="rounded-xl border border-line bg-surface p-3.5" aria-label="包内配套资源">
      <p class="flex items-center justify-between text-xs font-semibold text-ink">
        <span class="flex items-center gap-1.5">
          <FileCode2 :size="14" class="text-accent" />
          配套资源
        </span>
        <span class="rounded bg-soft px-1.5 py-0.5 font-mono text-[10px] text-muted">{{
          resources.length
        }}</span>
      </p>
      <ul v-if="resources.length" class="mt-2.5 max-h-48 space-y-1 overflow-y-auto">
        <li
          v-for="path in resources"
          :key="path"
          class="truncate font-mono text-[11px] text-muted"
          :title="path"
        >
          {{ path }}
        </li>
      </ul>
      <p v-else class="mt-2 text-xs text-muted">仅包含 SKILL.md，无额外文件</p>
    </section>
  </aside>
</template>
