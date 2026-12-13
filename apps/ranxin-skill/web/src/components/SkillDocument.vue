<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ source: string; resources: string[] }>();
type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph" | "code"; text: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "table"; header: string[]; rows: string[][] };

const heading = /^(#{1,6})\s+(.+)$/;
const fence = /^\s*(`{3,}|~{3,})(.*)$/;
const listItem = /^\s*(?:([-+*])|(\d+[.)]))\s+(.+)$/;
const tableDivider = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)+\|?\s*$/;
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

function inline(text: string) {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]\n]+\]\([^\s)]+\))/).map((part) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return { tag: "code", text: part.slice(1, -1) };
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return { tag: "strong", text: part.slice(2, -2) };
    }

    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (!link) return { tag: "span", text: part };
    const [, label, target] = link;
    if (!target) return { tag: "span", text: label };
    const url = URL.canParse(target) ? new URL(target) : undefined;
    if (url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password) {
      return {
        tag: "a",
        text: label,
        attrs: { href: url.href, target: "_blank", rel: "noopener noreferrer" },
      };
    }
    return {
      tag: "span",
      text: label,
      attrs: { title: target, class: "decoration-dotted underline underline-offset-4" },
    };
  });
}

const blocks = computed(() => {
  const lines = props.source.replace(/\r\n/g, "\n").split("\n");
  const frontmatterEnd =
    lines[0]?.trim() === "---"
      ? lines.findIndex((line, index) => index > 0 && line.trim() === "---")
      : -1;
  const result: Block[] = [];
  for (let index = frontmatterEnd + 1; index < lines.length; ) {
    const line = lines[index] ?? "";
    const startFence = line.match(fence);
    const title = line.match(heading);
    const item = line.match(listItem);
    index += 1;
    if (!line.trim()) continue;
    if (startFence) {
      const marker = startFence[1] ?? "";
      const code: string[] = [];
      while (index < lines.length) {
        const next = lines[index++] ?? "";
        const close = next.match(fence);
        if (close?.[1]?.startsWith(marker) && !close[2]?.trim()) break;
        code.push(next);
      }
      result.push({ kind: "code", text: code.join("\n") });
    } else if (title) {
      result.push({
        kind: "heading",
        level: Math.min(6, (title[1]?.length ?? 1) + 2),
        text: title[2] ?? "",
      });
    } else if (item) {
      const ordered = !!item[2];
      const items = [item[3] ?? ""];
      for (
        let next = lines[index]?.match(listItem);
        next && !!next[2] === ordered;
        next = lines[index]?.match(listItem)
      ) {
        items.push(next[3] ?? "");
        index += 1;
      }
      result.push({ kind: "list", ordered, items });
    } else if (line.includes("|") && tableDivider.test(lines[index] ?? "")) {
      index += 1;
      const rows: string[][] = [];
      while (lines[index]?.includes("|") && lines[index]?.trim())
        rows.push(cells(lines[index++] ?? ""));
      result.push({ kind: "table", header: cells(line), rows });
    } else {
      const paragraph = [line];
      while (
        lines[index]?.trim() &&
        !heading.test(lines[index] ?? "") &&
        !fence.test(lines[index] ?? "") &&
        !listItem.test(lines[index] ?? "") &&
        !tableDivider.test(lines[index + 1] ?? "")
      ) {
        paragraph.push(lines[index++] ?? "");
      }
      result.push({ kind: "paragraph", text: paragraph.join("\n") });
    }
  }
  return result;
});
</script>

<template>
  <article class="skill-prose grid min-w-0 gap-4 text-[0.9375rem] leading-7 text-ink">
    <template v-for="(block, index) in blocks" :key="index">
      <component
        :is="`h${block.level}`"
        v-if="block.kind === 'heading'"
        class="wrap-break-word font-bold tracking-tight"
        :class="
          block.level === 3
            ? 'mt-1 text-2xl leading-tight'
            : 'mt-3 border-b border-line/15 pb-1 text-lg leading-snug'
        "
      >
        {{ block.text }}
      </component>
      <pre
        v-else-if="block.kind === 'code'"
        class="min-w-0 overflow-x-auto rounded-xl border border-line/15 bg-cream px-4 py-3 text-[0.8125rem] leading-6"
      ><code>{{ block.text }}</code></pre>
      <component
        :is="block.ordered ? 'ol' : 'ul'"
        v-else-if="block.kind === 'list'"
        class="space-y-1 pl-6 marker:text-moss"
        :class="block.ordered ? 'list-decimal' : 'list-disc'"
      >
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          <component
            :is="part.tag"
            v-for="(part, i) in inline(item)"
            :key="i"
            v-bind="part.attrs ?? {}"
            >{{
              part.text
            }}</component
          >
        </li>
      </component>
      <div
        v-else-if="block.kind === 'table'"
        class="min-w-0 overflow-x-auto rounded-xl border border-line/20"
      >
        <table class="w-full border-collapse text-left text-sm leading-6">
          <thead class="bg-leaf/55">
            <tr>
              <th
                v-for="(cell, i) in block.header"
                :key="i"
                scope="col"
                class="px-3 py-2 whitespace-nowrap"
              >
                {{ cell }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, i) in block.rows"
              :key="i"
              class="border-t border-line/15 even:bg-cream/55"
            >
              <td v-for="(cell, j) in row" :key="j" class="px-3 py-2 align-top">
                <component
                  :is="part.tag"
                  v-for="(part, k) in inline(cell)"
                  :key="k"
                  v-bind="part.attrs ?? {}"
                  >{{
                    part.text
                  }}</component
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="whitespace-pre-line">
        <component
          :is="part.tag"
          v-for="(part, i) in inline(block.text)"
          :key="i"
          v-bind="part.attrs ?? {}"
          >{{
            part.text
          }}</component
        >
      </p>
    </template>

    <style scoped>
    @reference "../style.css";

    .skill-prose :deep(a) {
      @apply font-medium text-moss underline decoration-moss/45 underline-offset-4 hover:decoration-moss;
    }

    .skill-prose :deep(:not(pre) > code) {
      @apply rounded bg-leaf/35 px-1 py-0.5 text-[0.875em];
    }

    .skill-prose :deep(td:not(:last-child) code) {
      @apply whitespace-nowrap;
    }

    .skill-prose :deep(td:last-child) {
      min-width: 11rem;
    }

    .skill-prose p,
    .skill-prose li {
      overflow-wrap: anywhere;
    }
    </style>
    <details v-if="resources.length" class="rounded-lg border border-line p-3">
      <summary class="cursor-pointer font-semibold">包内文件</summary>
      <ul class="mt-2 list-disc pl-5">
        <li v-for="path in resources" :key="path"><code>{{ path }}</code></li>
      </ul>
    </details>
    <details class="rounded-lg border border-line p-3">
      <summary class="cursor-pointer font-semibold">查看 SKILL.md 原文</summary>
      <pre class="mt-2 overflow-x-auto whitespace-pre-wrap">{{ source }}</pre>
    </details>
  </article>
</template>

<style scoped>
@reference "../style.css";

.skill-prose :deep(a) {
  @apply font-medium text-moss underline decoration-moss/45 underline-offset-4 hover:decoration-moss;
}

.skill-prose :deep(:not(pre) > code) {
  @apply rounded bg-leaf/35 px-1 py-0.5 text-[0.875em];
}

.skill-prose :deep(td:not(:last-child) code) {
  @apply whitespace-nowrap;
}

.skill-prose :deep(td:last-child) {
  min-width: 11rem;
}

.skill-prose p,
.skill-prose li {
  overflow-wrap: anywhere;
}
</style>
