<script setup lang="ts">
import type { InlineToken } from "@/types/markdown";

const props = defineProps<{
  tokens: InlineToken[];
  resolveHref?: (href: string) => string | null;
}>();

function hrefOf(href: string): string | null {
  return props.resolveHref ? props.resolveHref(href) : href;
}

function isExternal(href: string): boolean {
  return /^https?:/i.test(href);
}
</script>

<template>
  <template v-for="(token, index) in tokens" :key="index">
    <template v-if="token.type === 'text'">{{ token.value }}</template>
    <code
      v-else-if="token.type === 'code'"
      class="rounded-sm border border-line/80 bg-white/70 px-1 py-0.5 font-mono text-[0.85em] text-ink"
    >
      {{ token.value }}
    </code>
    <strong v-else-if="token.type === 'strong'" class="font-semibold text-ink">
      <MarkdownInline :tokens="token.children" :resolve-href="resolveHref" />
    </strong>
    <em v-else-if="token.type === 'em'" class="italic">
      <MarkdownInline :tokens="token.children" :resolve-href="resolveHref" />
    </em>
    <template v-else-if="token.type === 'link'">
      <a
        v-if="hrefOf(token.href)"
        :href="hrefOf(token.href) ?? undefined"
        :target="isExternal(token.href) ? '_blank' : undefined"
        :rel="isExternal(token.href) ? 'noopener noreferrer' : undefined"
        class="text-accent underline decoration-accent/35 underline-offset-2 transition-colors hover:decoration-accent"
      >
        <MarkdownInline :tokens="token.children" :resolve-href="resolveHref" />
      </a>
      <span v-else class="text-ink-soft">
        <MarkdownInline :tokens="token.children" :resolve-href="resolveHref" />
      </span>
    </template>
  </template>
</template>
