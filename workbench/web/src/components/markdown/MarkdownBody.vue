<script setup lang="ts">
import { computed } from "vue";
import MarkdownInline from "@/components/markdown/MarkdownInline.vue";
import { parseMarkdown, resolveMarkdownHref } from "@/lib/markdown";

const props = defineProps<{
  source: string;
  projectId: string;
}>();

const blocks = computed(() => parseMarkdown(props.source));
const resolveHref = (href: string) => resolveMarkdownHref(href, props.projectId);
</script>

<template>
  <div class="space-y-3 text-[13px] leading-7 text-ink/90">
    <template v-for="(block, index) in blocks" :key="index">
      <h2
        v-if="block.type === 'heading' && block.level <= 2"
        class="flex items-baseline gap-3 pt-1 font-serif text-lg leading-snug text-ink"
      >
        <span class="font-mono text-[10px] tracking-widest text-ochre">0{{ block.level }}</span>
        <MarkdownInline :tokens="block.children" :resolve-href="resolveHref" />
      </h2>
      <h3
        v-else-if="block.type === 'heading'"
        class="pt-1 font-serif text-base leading-snug text-ink"
      >
        <MarkdownInline :tokens="block.children" :resolve-href="resolveHref" />
      </h3>
      <p v-else-if="block.type === 'paragraph'" class="whitespace-pre-line">
        <MarkdownInline :tokens="block.children" :resolve-href="resolveHref" />
      </p>
      <div v-else-if="block.type === 'code'" class="overflow-hidden border border-line bg-white/60">
        <div
          v-if="block.lang"
          class="border-b border-line px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft"
        >
          {{ block.lang }}
        </div>
        <pre
          class="overflow-x-auto px-3 py-3 text-[12px] leading-6"
        ><code class="font-mono">{{ block.value }}</code></pre>
      </div>
      <ol
        v-else-if="block.type === 'list' && block.ordered"
        class="list-decimal space-y-1 pl-5 marker:font-mono marker:text-[11px] marker:text-ink-soft"
      >
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          <MarkdownInline :tokens="item" :resolve-href="resolveHref" />
        </li>
      </ol>
      <ul v-else-if="block.type === 'list'" class="list-disc space-y-1 pl-5 marker:text-ink-soft">
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          <MarkdownInline :tokens="item" :resolve-href="resolveHref" />
        </li>
      </ul>
      <div v-else-if="block.type === 'table'" class="overflow-x-auto border border-line">
        <table class="w-full border-collapse text-left text-xs">
          <thead class="bg-paper-deep/70">
            <tr>
              <th
                v-for="(cell, cellIndex) in block.header"
                :key="cellIndex"
                class="border-b border-line px-3 py-2 font-mono text-[10px] font-medium uppercase tracking-wider text-ink-soft"
              >
                <MarkdownInline :tokens="cell" :resolve-href="resolveHref" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in block.rows" :key="rowIndex" class="even:bg-white/40">
              <td
                v-for="(cell, cellIndex) in row"
                :key="cellIndex"
                class="border-b border-line/70 px-3 py-2 align-top"
              >
                <MarkdownInline :tokens="cell" :resolve-href="resolveHref" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <hr v-else-if="block.type === 'hr'" class="border-line">
    </template>
  </div>
</template>
