<template>
  <span class="g-badge" :class="[`g-badge--${tone}`, { 'g-badge--dot': dot }]">
    <span v-if="dot" class="g-badge__dot" aria-hidden="true" />
    <slot />
  </span>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  tone?: 'neutral' | 'sakura' | 'sky' | 'gold' | 'ok' | 'warn' | 'alert' | 'violet'
  dot?: boolean
}>(), {
  tone: 'neutral',
  dot: false,
})
</script>

<style scoped>
.g-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 2px 8px;
  border: 1px solid transparent;
  border-radius: var(--r-pill);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.03em;
  line-height: 1.6;
  white-space: nowrap;
  vertical-align: middle;
}

.g-badge--dot {
  padding-left: 7px;
}

.g-badge__dot {
  width: 4px;
  height: 4px;
  flex-shrink: 0;
  border-radius: 50%;
  background: currentColor;
}

.g-badge--neutral {
  color: var(--fg-2);
  background: rgba(237, 234, 244, 0.06);
  border-color: var(--line-2);
}

.g-badge--sakura {
  color: var(--sakura);
  background: rgba(var(--sakura-rgb) / 0.11);
  border-color: rgba(var(--sakura-rgb) / 0.24);
}

.g-badge--sky {
  color: var(--sky);
  background: rgba(var(--sky-rgb) / 0.1);
  border-color: rgba(var(--sky-rgb) / 0.22);
}

.g-badge--gold {
  color: var(--gold);
  background: rgba(var(--gold-rgb) / 0.1);
  border-color: rgba(var(--gold-rgb) / 0.24);
}

.g-badge--ok {
  color: var(--ok);
  background: rgba(var(--ok-rgb) / 0.1);
  border-color: rgba(var(--ok-rgb) / 0.24);
}

.g-badge--warn {
  color: var(--warn);
  background: rgba(var(--warn-rgb) / 0.1);
  border-color: rgba(var(--warn-rgb) / 0.24);
}

.g-badge--alert {
  color: var(--alert);
  background: rgba(var(--alert-rgb) / 0.1);
  border-color: rgba(var(--alert-rgb) / 0.26);
}

.g-badge--violet {
  color: #c7b3f2;
  background: rgba(167, 139, 250, 0.11);
  border-color: rgba(167, 139, 250, 0.24);
}
</style>
