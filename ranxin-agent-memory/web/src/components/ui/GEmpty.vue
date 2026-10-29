<template>
  <div class="g-empty">
    <div class="g-empty__mark">
      <RIcon v-if="icon" :icon="icon" :size="22" />
    </div>
    <h3 class="g-empty__title">{{ title }}</h3>
    <p v-if="description" class="g-empty__desc">{{ description }}</p>
    <div v-if="$slots.default" class="g-empty__actions">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import RIcon from '@/components/RIcon.vue'

withDefaults(defineProps<{
  title: string
  description?: string
  icon?: unknown
}>(), {
  description: '',
})
</script>

<style scoped>
.g-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 56px 24px;
  border: 1px dashed var(--line-2);
  border-radius: var(--r-lg);
  background: linear-gradient(180deg, rgba(237, 234, 244, 0.014), transparent);
  text-align: center;
}

.g-empty__mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  margin-bottom: 4px;
  border: 1px solid rgba(var(--sakura-rgb) / 0.22);
  border-radius: 50%;
  background: rgba(var(--sakura-rgb) / 0.07);
  color: var(--sakura);
}

.g-empty__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 16px;
  font-weight: 600;
  color: var(--fg-1);
}

.g-empty__desc {
  margin: 0;
  max-width: 340px;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--fg-3);
}

.g-empty__actions {
  margin-top: 8px;
  display: flex;
  gap: 10px;
}
</style>
