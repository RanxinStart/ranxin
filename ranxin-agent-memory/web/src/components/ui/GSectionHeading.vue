<template>
  <header class="g-heading">
    <div class="g-heading__row">
      <div class="g-heading__main">
        <span v-if="eyebrow" class="label-caps g-heading__eyebrow">{{ eyebrow }}</span>
        <h1 class="g-heading__title">{{ title }}</h1>
        <p v-if="description" class="g-heading__desc">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="g-heading__actions">
        <slot name="actions" />
      </div>
    </div>
    <hr class="rule-fade g-heading__rule" />
  </header>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  eyebrow?: string
  description?: string
}>(), {
  eyebrow: '',
  description: '',
})
</script>

<style scoped>
.g-heading {
  display: flex;
  flex-direction: column;
}

.g-heading__row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  flex-wrap: wrap;
}

.g-heading__main {
  min-width: 0;
}

.g-heading__eyebrow {
  display: block;
  margin-bottom: 9px;
  color: var(--sakura);
}

.g-heading__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: clamp(23px, 2.1vw, 30px);
  font-weight: 600;
  letter-spacing: 0.015em;
  line-height: 1.3;
  color: var(--fg-1);
}

.g-heading__desc {
  margin: 9px 0 0;
  max-width: 680px;
  font-size: 13px;
  line-height: 1.8;
  color: var(--fg-3);
}

.g-heading__actions {
  display: flex;
  align-items: center;
  gap: 9px;
  padding-bottom: 2px;
}

.g-heading__rule {
  margin: 18px 0 0;
}
</style>
