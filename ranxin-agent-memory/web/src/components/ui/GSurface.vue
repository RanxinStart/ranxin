<template>
  <component
    :is="as"
    class="g-surface"
    :class="[
      `g-surface--${tone}`,
      `g-surface--pad-${padding}`,
      { 'g-surface--hover': hoverable, 'paper-scope': tone === 'paper' },
    ]"
  >
    <slot />
  </component>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  as?: string
  tone?: 'card' | 'raised' | 'inset' | 'paper' | 'plain'
  padding?: 'none' | 'sm' | 'md' | 'lg'
  hoverable?: boolean
}>(), {
  as: 'div',
  tone: 'card',
  padding: 'md',
  hoverable: false,
})
</script>

<style scoped>
.g-surface {
  position: relative;
  border: 1px solid var(--line-2);
  border-radius: var(--r-lg);
  transition:
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    transform var(--dur-2) var(--ease-out);
}

/* ── 语气 ── */
.g-surface--card {
  background: var(--surface-card);
}

.g-surface--raised {
  background: var(--surface-raised);
  box-shadow: var(--shadow-2);
}

.g-surface--inset {
  background: var(--surface-inset);
  border-color: var(--line-1);
  border-radius: var(--r-md);
}

.g-surface--paper {
  background: var(--paper);
  border-color: var(--paper-line-soft);
  border-radius: var(--r-lg);
  box-shadow: var(--shadow-2);
  color: var(--paper-fg-1);
}

.g-surface--plain {
  background: transparent;
  border-color: transparent;
  border-radius: 0;
}

/* ── 内边距 ── */
.g-surface--pad-none {
  padding: 0;
}

.g-surface--pad-sm {
  padding: 14px;
}

.g-surface--pad-md {
  padding: 18px;
}

.g-surface--pad-lg {
  padding: 24px;
}

/* ── 可交互 ── */
.g-surface--hover {
  cursor: pointer;
}

.g-surface--hover:hover {
  border-color: rgba(var(--sakura-rgb) / 0.4);
  background: var(--surface-hover);
  transform: translateY(-1px);
  box-shadow: var(--shadow-2);
}

@media (min-width: 1920px) {
  .g-surface--pad-lg {
    padding: 30px;
  }
}
</style>
