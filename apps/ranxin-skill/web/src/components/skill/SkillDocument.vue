<script setup lang="ts">
import { Check, Copy } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";
import { copyText } from "@/lib/clipboard";
import { type InlinePart, inlineParts, parseMarkdown } from "@/lib/markdown";

const props = defineProps<{ source: string }>();
const parsed = computed(() => parseMarkdown(props.source));
const copiedCode = ref<number | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

onBeforeUnmount(() => clearTimeout(timer));

async function copyCode(text: string, index: number) {
  if (!(await copyText(text))) return;
  copiedCode.value = index;
  clearTimeout(timer);
  timer = setTimeout(() => {
    copiedCode.value = null;
  }, 1800);
}

function partClass(tag: InlinePart["tag"]): string {
  if (tag === "code") return "rounded bg-soft px-1.5 py-0.5 font-mono text-[0.85em] text-accent";
  if (tag === "a") {
    return "font-medium text-accent underline decoration-accent/35 underline-offset-4 hover:decoration-accent";
  }
  if (tag === "strong") return "font-semibold text-ink";
  return "";
}
</script>

<template>
  <article class="min-w-0 space-y-4 text-[14.5px] leading-7 text-ink/90">
    <template v-for="(block, index) in parsed.blocks" :key="index">
      <component
        :is="`h${block.level}`"
        v-if="block.kind === 'heading'"
        :id="block.id"
        class="scroll-mt-4 font-semibold tracking-tight wrap-break-word text-ink"
        :class="
          block.level === 3
            ? 'mt-7 border-b border-line pb-2 text-xl first:mt-0'
            : block.level === 4
              ? 'mt-6 text-base first:mt-0'
              : 'mt-4 text-sm text-muted first:mt-0'
        "
      >
        {{ block.text }}
      </component>

      <div
        v-else-if="block.kind === 'code'"
        class="my-5 overflow-hidden rounded-xl border border-line bg-[#141d27] shadow-sm"
      >
        <div
          class="flex items-center justify-between border-b border-white/10 bg-white/[0.03] px-3.5 py-1.5"
        >
          <span class="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
            {{ block.language || "code" }}
          </span>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-accent"
            :aria-label="`复制代码片段 ${index + 1}`"
            @click="copyCode(block.text, index)"
          >
            <Check v-if="copiedCode === index" :size="12" class="text-emerald-300" />
            <Copy v-else :size="12" />
            {{ copiedCode === index ? "已复制" : "复制" }}
          </button>
        </div>
        <pre
          class="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px] leading-6 text-[#dcebf5]"
          v-text="block.text"
        />
      </div>

      <blockquote
        v-else-if="block.kind === 'quote'"
        class="rounded-r-xl border-l-[3px] border-accent bg-accent-soft/65 px-4 py-3 whitespace-pre-line text-muted"
      >
        {{ block.text }}
      </blockquote>

      <component
        :is="block.ordered ? 'ol' : 'ul'"
        v-else-if="block.kind === 'list'"
        class="space-y-1.5 pl-5 marker:text-accent"
        :class="block.ordered ? 'list-decimal' : 'list-disc'"
      >
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex" class="pl-0.5 wrap-anywhere">
          <component
            :is="part.tag"
            v-for="(part, i) in inlineParts(item)"
            :key="i"
            v-bind="part.attrs ?? {}"
            :class="partClass(part.tag)"
          >
            {{ part.text }}
          </component>
        </li>
      </component>

      <div
        v-else-if="block.kind === 'table'"
        class="my-5 overflow-x-auto rounded-xl border border-line"
      >
        <table class="w-full border-collapse text-left text-[13px] leading-6">
          <thead class="bg-soft text-ink">
            <tr>
              <th
                v-for="(cell, i) in block.header"
                :key="i"
                scope="col"
                class="border-b border-line px-3.5 py-2.5 font-medium whitespace-nowrap"
              >
                {{ cell }}
              </th>
            </tr>
          </thead>
          <tbody class="divide-y divide-line bg-surface">
            <tr v-for="(row, i) in block.rows" :key="i" class="align-top">
              <td
                v-for="(cell, j) in row"
                :key="j"
                class="min-w-32 px-3.5 py-2.5 text-muted wrap-anywhere"
              >
                <component
                  :is="part.tag"
                  v-for="(part, k) in inlineParts(cell)"
                  :key="k"
                  v-bind="part.attrs ?? {}"
                  :class="partClass(part.tag)"
                >
                  {{ part.text }}
                </component>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <p v-else class="whitespace-pre-line wrap-anywhere">
        <component
          :is="part.tag"
          v-for="(part, i) in inlineParts(block.text)"
          :key="i"
          v-bind="part.attrs ?? {}"
          :class="partClass(part.tag)"
        >
          {{ part.text }}
        </component>
      </p>
    </template>
  </article>
</template>
