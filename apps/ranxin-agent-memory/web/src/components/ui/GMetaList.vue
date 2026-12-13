<template>
  <dl class="g-meta" :class="`g-meta--${columns}`">
    <div v-for="item in items" :key="item.label" class="g-meta__item">
      <dt class="g-meta__label">{{ item.label }}</dt>
      <dd class="g-meta__value" :class="[item.mono ? 'is-mono' : '', item.tone ? `is-${item.tone}` : '']">
        {{ item.value }}
      </dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import type { MetaItem } from '@/types'

withDefaults(defineProps<{
  items: MetaItem[]
  columns?: 1 | 2 | 3
}>(), {
  columns: 2,
})
</script>

<style scoped>
.g-meta {
  display: grid;
  gap: 14px 24px;
  margin: 0;
}

.g-meta--1 {
  grid-template-columns: minmax(0, 1fr);
}

.g-meta--2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.g-meta--3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.g-meta__item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.g-meta__label {
  font-family: var(--font-sans);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.g-meta__value {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--fg-1);
  word-break: break-word;
}

.g-meta__value.is-mono {
  font-family: var(--font-mono);
  font-size: 11.5px;
}

.g-meta__value.is-ok {
  color: var(--ok);
}

.g-meta__value.is-warn {
  color: var(--warn);
}

.g-meta__value.is-alert {
  color: var(--alert);
}

.g-meta__value.is-sakura {
  color: var(--sakura);
}

.g-meta__value.is-sky {
  color: var(--sky);
}

@media (max-width: 560px) {
  .g-meta--2,
  .g-meta--3 {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
