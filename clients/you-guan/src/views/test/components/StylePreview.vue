<script setup lang="ts">
type SwatchGroup = {
  title: string;
  swatches: { name: string; var: string }[];
};

const groups: SwatchGroup[] = [
  {
    title: "主题色",
    swatches: [
      { name: "primary-deep", var: "--color-primary-deep" },
      { name: "primary", var: "--color-primary" },
      { name: "primary-light", var: "--color-primary-light" },
      { name: "secondary-deep", var: "--color-secondary-deep" },
      { name: "secondary", var: "--color-secondary" },
      { name: "secondary-light", var: "--color-secondary-light" },
    ],
  },
  {
    title: "背景色",
    swatches: [
      { name: "bg-deepest", var: "--color-bg-deepest" },
      { name: "bg-deep", var: "--color-bg-deep" },
      { name: "bg-dark", var: "--color-bg-dark" },
      { name: "bg-panel", var: "--color-bg-panel" },
      { name: "bg-card", var: "--color-bg-card" },
    ],
  },
  {
    title: "文字色",
    swatches: [
      { name: "text-primary", var: "--color-text-primary" },
      { name: "text-white", var: "--color-text-white" },
      { name: "text-muted", var: "--color-text-muted" },
      { name: "text-muted-2", var: "--color-text-muted-2" },
      { name: "text-muted-3", var: "--color-text-muted-3" },
      { name: "text-color (legacy)", var: "--text-color" },
      { name: "text-color-1 (legacy)", var: "--text-color-1" },
      { name: "text-color-2 (legacy)", var: "--text-color-2" },
      { name: "text-color-3 (legacy)", var: "--text-color-3" },
    ],
  },
  {
    title: "边框色",
    swatches: [
      { name: "border-purple", var: "--color-border-purple" },
      { name: "border-purple-2", var: "--color-border-purple-2" },
      { name: "border-purple-3", var: "--color-border-purple-3" },
      { name: "border-purple-4", var: "--color-border-purple-4" },
      { name: "border-pink", var: "--color-border-pink" },
      { name: "border-pink-hover", var: "--color-border-pink-hover" },
    ],
  },
  {
    title: "半透明背景色",
    swatches: [
      { name: "bg-purple-subtle", var: "--color-bg-purple-subtle" },
      { name: "bg-purple", var: "--color-bg-purple" },
      { name: "bg-pink-subtle", var: "--color-bg-pink-subtle" },
      { name: "bg-pink", var: "--color-bg-pink" },
      { name: "bg-pink-active", var: "--color-bg-pink-active" },
      { name: "bg-input", var: "--color-bg-input" },
      { name: "bg-input-dark", var: "--color-bg-input-dark" },
    ],
  },
  {
    title: "阴影色",
    swatches: [
      { name: "shadow-pink", var: "--color-shadow-pink" },
      { name: "shadow-pink-strong", var: "--color-shadow-pink-strong" },
    ],
  },
];

const tailwindStyle = {
  groupTitle: 'text-sm font-semibold text-[var(--color-primary-light)] mb-3 flex items-center gap-2',
  card: 'p-4 rounded-md border border-[var(--color-border-purple-2)] bg-[var(--color-bg-panel)]',
  swatchCell: 'flex flex-col gap-1.5 p-2.5 rounded-md border border-[var(--color-border-purple-2)] bg-[var(--color-bg-deep)]',
} as const;
</script>

<template>
  <div class="space-y-6">
    <p class="text-xs text-[var(--color-text-3)]">
      所有组件必须使用 CSS 变量，禁止硬编码颜色值。下方为当前主题色板快照。
    </p>

    <div
      v-for="group in groups"
      :key="group.title"
    >
      <div :class="tailwindStyle.groupTitle">
        <span class="text-[var(--color-primary)]">◆</span>
        {{ group.title }}
      </div>
      <div :class="tailwindStyle.card">
        <div class="grid grid-cols-3 md:grid-cols-4 gap-2">
          <div
            v-for="sw in group.swatches"
            :key="sw.name"
            :class="tailwindStyle.swatchCell"
          >
            <div
              class="w-full h-10 rounded border border-[var(--color-border-purple-3)]"
              :style="{ backgroundColor: `var(${sw.var})` }"
            />
            <span class="text-[11px] text-[var(--text-color)] font-mono">{{ sw.name }}</span>
            <span class="text-[10px] text-[var(--color-text-3)] font-mono break-all">{{ sw.var }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
