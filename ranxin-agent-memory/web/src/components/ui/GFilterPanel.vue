<template>
  <GSurface padding="md" class="g-filter" :class="{ 'is-open': open }">
    <div class="g-filter__head">
      <button type="button" class="g-filter__toggle" @click="open = !open">
        <span class="label-caps">{{ label }}</span>
        <span v-if="count" class="g-filter__count">{{ count }}</span>
        <svg class="g-filter__chevron" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <div v-if="$slots.actions" class="g-filter__actions">
        <slot name="actions" />
      </div>
    </div>

    <div class="g-filter__body">
      <slot />
    </div>
  </GSurface>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import GSurface from '@/components/ui/GSurface.vue'

withDefaults(defineProps<{
  label: string
  count?: number
}>(), {
  count: 0,
})

// 窄屏下默认收起，避免筛选器把列表推到屏幕之外
const open = ref(false)
</script>

<style scoped>
.g-filter {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.g-filter__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.g-filter__toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: default;
}

.g-filter__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 5px;
  border-radius: var(--r-pill);
  background: rgba(var(--sakura-rgb) / 0.14);
  font-family: var(--font-mono);
  font-size: 9.5px;
  color: var(--sakura);
}

.g-filter__chevron {
  display: none;
  width: 11px;
  height: 11px;
  color: var(--fg-4);
  transition: transform var(--dur-2) var(--ease-out);
}

.g-filter__body {
  display: flex;
  flex-direction: column;
  gap: 13px;
}

@media (max-width: 980px) {
  .g-filter__toggle {
    cursor: pointer;
  }

  .g-filter__chevron {
    display: block;
  }

  .g-filter__body {
    display: none;
  }

  .g-filter.is-open .g-filter__body {
    display: flex;
  }

  .g-filter.is-open .g-filter__chevron {
    transform: rotate(180deg);
  }
}
</style>
