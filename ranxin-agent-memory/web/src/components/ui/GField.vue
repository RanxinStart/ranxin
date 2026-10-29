<template>
  <div class="g-field">
    <div class="g-field__top">
      <span class="label-caps">{{ label }}</span>
      <slot name="aside" />
    </div>
    <slot />
    <p v-if="hint" class="g-field__hint">{{ hint }}</p>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  label: string
  hint?: string
}>(), {
  hint: '',
})
</script>

<style scoped>
.g-field {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.g-field__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.g-field__hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.55;
  color: var(--fg-4);
}
</style>
