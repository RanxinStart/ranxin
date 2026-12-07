<script setup lang="ts">
import type { CSSProperties } from "vue";
import { computed, ref } from "vue";
import type { RuleDesign } from "@/types/rules";

const props = defineProps<{ design: RuleDesign }>();
const paused = ref(false);
const replayKey = ref(0);
const layoutClass = computed(() => `design-${props.design.layout ?? "galgame"}`);
const themeStyle = computed(
  () =>
    ({
      "--design-accent": props.design.palette?.[2]?.value ?? "#8ed1e8",
      "--design-paper": props.design.palette?.[0]?.value ?? "#171a2a",
      "--design-panel": props.design.palette?.[1]?.value ?? "#25283a",
      "--motion-fade": `${props.design.gallery?.motion.fadeMs ?? 500}ms`,
      "--motion-transition": `${props.design.gallery?.motion.transitionMs ?? 700}ms`,
      "--motion-breathe": `${props.design.gallery?.motion.breatheMs ?? 5000}ms`,
    }) as CSSProperties,
);
const samples = computed(() => props.design.gallery?.samples ?? []);
const typography = computed(() => props.design.typography ?? []);
const previewCards = computed(() => {
  const items = props.design.workflow ?? props.design.views;
  if (items) {
    return items.map((item) => ({
      title: item.title ?? "",
      body: item.body ?? item.note ?? "",
    }));
  }
  return typography.value.map((item) => ({ title: item.label, body: item.sample }));
});
</script>

<template>
  <section
    id="design-preview"
    class="rule-design rounded-2xl border border-line p-4 sm:p-6"
    :class="[layoutClass, paused ? 'motion-paused' : '']"
    :style="themeStyle"
  >
    <aside
      id="design-reference"
      class="mb-5 border-l-4 border-[var(--design-accent)] bg-surface/75 p-4"
    >
      <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">
        Optional reference
      </p>
      <h2 class="mt-1 font-semibold">可选设计参考 · 按需采用</h2>
      <p class="mt-2 text-sm leading-6 text-ink-soft">
        {{ design.usage?.summary ?? "按实际页面内容选择适用的构图、组件与动效。" }}
      </p>
    </aside>

    <header
      class="design-hero relative overflow-hidden rounded-xl border border-[var(--design-accent)]/40 p-6 sm:p-10"
    >
      <p class="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--design-accent)]">
        {{ design.layout ?? "DESIGN STUDY" }} / 设计样张
      </p>
      <h2 class="design-title mt-4 max-w-3xl text-4xl font-black leading-tight sm:text-6xl">
        {{ design.title }}
      </h2>
      <p class="mt-4 max-w-2xl text-sm leading-7 text-ink-soft sm:text-base">
        {{ design.subtitle }}
      </p>
      <blockquote
        v-if="design.dialogue"
        class="mt-7 max-w-xl border-l-2 border-[var(--design-accent)] pl-4 text-lg italic"
      >
        {{ design.dialogue }}
      </blockquote>
      <p v-if="design.caption" class="mt-7 max-w-2xl text-xs leading-6 text-ink-soft">
        {{ design.caption }}
      </p>
    </header>

    <div v-if="samples.length" class="mt-6">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-soft">Five scenes</p>
          <h2 class="text-xl font-semibold">把理念放进不同的画面里</h2>
        </div>
        <div class="flex gap-2">
          <button type="button" class="btn-quiet" @click="replayKey++">重播演示</button>
          <button type="button" class="btn-quiet" :aria-pressed="paused" @click="paused = !paused">
            {{ paused ? "继续动效" : "暂停动效" }}
          </button>
        </div>
      </div>

      <nav class="mb-5 flex gap-2 overflow-x-auto pb-2" aria-label="设计样张">
        <a
          v-for="(sample, index) in samples"
          :key="sample.id"
          :href="`#design-sample-${sample.id}`"
          class="shrink-0 rounded-full border border-line bg-surface px-3 py-1.5 text-xs hover:border-accent"
        >
          {{ String(index + 1).padStart(2, "0") }}
          · {{ sample.title }}
        </a>
      </nav>

      <div :key="replayKey" class="space-y-5">
        <article
          v-for="(sample, index) in samples"
          :id="`design-sample-${sample.id}`"
          :key="sample.id"
          class="design-sample scroll-mt-5"
          :class="[`sample-${sample.kind}`, `sample-${index % 5}`]"
        >
          <header class="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h3 class="text-lg font-semibold">
              <span class="mr-3 font-mono text-xs text-[var(--design-accent)]">
                {{ String(index + 1).padStart(2, "0") }}
              </span>
              {{ sample.title }}
            </h3>
            <span class="font-mono text-[10px] text-ink-soft">#design-sample-{{ sample.id }}</span>
          </header>

          <div class="sample-stage relative overflow-hidden p-5 sm:p-8">
            <div v-if="sample.kind === 'opening'" class="sample-opening">
              <span class="sample-mark" aria-hidden="true">✦</span>
              <p class="font-mono text-[10px] uppercase tracking-[0.2em]">{{ design.title }}</p>
              <h4 class="design-title my-3 text-3xl font-black sm:text-5xl">
                {{ design.subtitle }}
              </h4>
              <p v-if="design.dialogue" class="max-w-lg text-sm leading-7">{{ design.dialogue }}</p>
            </div>
            <div v-else-if="sample.kind === 'dialogue'" class="grid gap-4 md:grid-cols-[1fr_auto]">
              <blockquote
                class="max-w-2xl border-l-2 border-[var(--design-accent)] pl-4 text-xl leading-relaxed"
              >
                {{ design.dialogue ?? sample.description }}
              </blockquote>
              <div class="grid gap-2 self-end text-xs">
                <span class="choice-chip">继续阅读</span>
                <span class="choice-chip">留下新的约定</span>
              </div>
            </div>
            <div v-else-if="sample.kind === 'collection' || sample.kind === 'album'">
              <p class="mb-4 text-xs tracking-widest">COLLECTION / 片段与物件</p>
              <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div
                  v-for="(swatch, swatchIndex) in design.palette?.slice(0, 6) ?? []"
                  :key="swatch.label"
                  class="collection-piece"
                  :style="{ '--piece-color': swatch.value }"
                >
                  <span class="font-mono text-[10px]">0{{ swatchIndex + 1 }}</span>
                  <strong class="mt-5 block text-sm">{{ swatch.label }}</strong>
                </div>
              </div>
            </div>
            <div v-else-if="sample.kind === 'reading'" class="reading-stage">
              <p class="font-mono text-[10px] tracking-widest">CHAPTER / 01</p>
              <h4 class="design-title my-4 text-2xl font-bold">{{ design.title }}</h4>
              <p class="max-w-3xl text-base leading-8">
                {{ typography[0]?.sample ?? design.subtitle }}
              </p>
              <p class="mt-4 max-w-3xl text-sm leading-7 opacity-75">
                {{ typography[0]?.reason ?? sample.description }}
              </p>
            </div>
            <div v-else-if="sample.kind === 'states' || sample.kind === 'comparison'">
              <p class="mb-4 text-xs tracking-widest">INTERACTION STATES / 状态反馈</p>
              <div class="flex flex-wrap items-center gap-3">
                <button type="button" class="sample-button">可操作</button>
                <button type="button" class="sample-button sample-button-active">已选中</button>
                <button type="button" class="sample-button" disabled>不可用</button>
                <span class="sample-badge">状态已说明</span>
              </div>
            </div>
            <div v-else class="grid gap-4 sm:grid-cols-3">
              <article
                v-for="(item, itemIndex) in previewCards"
                :key="`${itemIndex}-${item.title}`"
                class="sample-card"
              >
                <strong>{{ item.title }}</strong>
                <p class="mt-2 text-sm opacity-75">{{ item.body }}</p>
              </article>
            </div>
          </div>

          <p class="mt-3 flex flex-wrap justify-between gap-2 text-xs text-ink-soft">
            <span>{{ sample.description }}</span>
            <span>依据：{{ sample.basis }}</span>
          </p>
        </article>
      </div>

      <aside v-if="design.gallery?.motion.description" id="design-motion" class="mt-5 panel p-4">
        <h3 class="font-semibold">动效也属于设计本身</h3>
        <p class="mt-2 text-sm text-ink-soft">{{ design.gallery?.motion.description }}</p>
        <p class="mt-2 text-xs text-ink-soft">样张动效只影响展示，不改变规则或业务数据。</p>
      </aside>
    </div>

    <section v-if="design.palette?.length" id="palette" class="mt-8 scroll-mt-5">
      <h2 class="mb-3 text-lg font-semibold">配色表</h2>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <article
          v-for="color in design.palette"
          :key="color.label"
          class="overflow-hidden rounded-lg border border-line bg-surface"
        >
          <div class="h-16 border-b border-line" :style="{ backgroundColor: color.value }" />
          <div class="p-3">
            <strong class="block text-xs">{{ color.label }}</strong>
            <code class="mt-1 block font-mono text-[10px] text-ink-soft">{{ color.value }}</code>
          </div>
        </article>
      </div>
      <p v-if="design.paletteNote" class="mt-2 text-xs text-ink-soft">{{ design.paletteNote }}</p>
    </section>

    <section v-if="typography.length" id="typography" class="mt-8 scroll-mt-5">
      <h2 class="mb-3 text-lg font-semibold">字体层次</h2>
      <div class="grid gap-3 md:grid-cols-3">
        <article v-for="type in typography" :key="type.label" class="panel p-4">
          <p class="text-xs text-ink-soft">{{ type.label }}</p>
          <p
            class="my-4 text-xl"
            :class="type.role === 'serif' ? 'font-serif' : type.role === 'mono' ? 'font-mono' : ''"
          >
            {{ type.sample }}
          </p>
          <p class="text-xs leading-5 text-ink-soft">{{ type.reason }}</p>
        </article>
      </div>
    </section>

    <p v-if="design.caption" class="mt-6 text-xs leading-6 text-ink-soft">{{ design.caption }}</p>
  </section>
</template>

<style scoped src="./RuleDesign.css"></style>
