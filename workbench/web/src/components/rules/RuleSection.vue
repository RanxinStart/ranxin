<script setup lang="ts">
import type { RuleVisualSection } from "@/types/rules";

defineProps<{ section: RuleVisualSection }>();
</script>

<template>
  <section :id="section.id" class="scroll-mt-6">
    <header class="mb-4 flex items-baseline justify-between gap-4 border-b border-line pb-2">
      <h2 class="text-xl font-semibold tracking-tight">{{ section.title }}</h2>
      <a :href="`#${section.id}`" class="font-mono text-[10px] text-ink-soft">#{{ section.id }}</a>
    </header>

    <div v-if="section.type === 'flow'" class="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="panel relative p-4"
      >
        <span class="font-mono text-[10px] text-accent">{{
          String(index + 1).padStart(2, "0")
        }}</span>
        <h3 class="mt-2 font-semibold">{{ item.title }}</h3>
        <p class="mt-2 text-sm text-ink-soft">{{ item.body }}</p>
      </article>
    </div>

    <div v-else-if="section.type === 'layers'" class="space-y-2">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="grid gap-2 border-l-2 border-accent bg-surface px-4 py-3 sm:grid-cols-[10rem_1fr_1fr]"
      >
        <h3 class="font-semibold">{{ item.title }}</h3>
        <p class="text-sm text-ink-soft">{{ item.body }}</p>
        <p class="text-sm text-rose-700">{{ item.boundary }}</p>
      </article>
    </div>

    <div v-else-if="section.type === 'compare'" class="grid gap-3 md:grid-cols-2">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="panel p-4"
        :class="item.kind === 'bad' ? 'border-rose-300' : 'border-emerald-300'"
      >
        <h3 class="font-semibold">{{ item.title }}</h3>
        <ul class="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-soft">
          <li v-for="point in item.points ?? []" :key="point">{{ point }}</li>
        </ul>
      </article>
    </div>

    <div v-else-if="section.type === 'conditions'" class="space-y-2">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title ?? item.when}`"
        class="grid gap-2 rounded-lg border border-line bg-surface px-4 py-3 sm:grid-cols-[1fr_auto_1.2fr]"
      >
        <span class="text-sm text-ink-soft">{{ item.when ?? item.title }}</span>
        <span class="hidden text-ink-soft sm:block" aria-hidden="true">→</span>
        <span class="font-medium"
          >{{ item.action ?? item.body }}
          <small v-if="item.evidence" class="block font-normal text-ink-soft">{{
            item.evidence
          }}</small>
        </span>
      </article>
    </div>

    <div v-else-if="section.type === 'commands'" class="space-y-2">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="grid gap-2 border border-line bg-surface px-4 py-3 sm:grid-cols-[10rem_1fr]"
      >
        <span class="font-medium">{{ item.title }}</span>
        <div>
          <code class="block break-all font-mono text-sm text-accent">{{
            item.command ?? item.body
          }}</code>
          <p v-if="item.note" class="mt-1 text-xs text-ink-soft">{{ item.note }}</p>
        </div>
      </article>
    </div>

    <div v-else-if="section.type === 'studio'" class="grid gap-3 md:grid-cols-3">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="relative min-h-36 overflow-hidden border border-line bg-surface p-5"
        :class="index % 2 ? 'rotate-[0.3deg]' : '-rotate-[0.3deg]'"
      >
        <span class="absolute right-3 top-2 font-mono text-4xl text-accent/15"
          >0{{ index + 1 }}</span
        >
        <h3 class="relative font-semibold">{{ item.title }}</h3>
        <p class="relative mt-3 max-w-[32ch] text-sm text-ink-soft">{{ item.body }}</p>
      </article>
    </div>

    <div v-else class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <article
        v-for="(item, index) in section.items"
        :key="`${index}-${item.title}`"
        class="panel p-4"
      >
        <h3 class="font-semibold">{{ item.title }}</h3>
        <p class="mt-2 text-sm text-ink-soft">{{ item.body }}</p>
      </article>
    </div>

    <p v-if="section.note" class="mt-3 text-xs leading-6 text-ink-soft">{{ section.note }}</p>
  </section>
</template>
