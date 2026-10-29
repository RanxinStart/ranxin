<template>
  <textarea
    class="g-textarea"
    :class="{ 'g-textarea--mono': mono }"
    :value="modelValue"
    :rows="rows"
    :disabled="disabled"
    v-bind="$attrs"
    @input="onInput"
  />
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  modelValue: string
  rows?: number
  mono?: boolean
  disabled?: boolean
}>(), {
  rows: 6,
  mono: false,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const onInput = (event: Event) => {
  emit('update:modelValue', (event.target as HTMLTextAreaElement).value)
}
</script>

<style scoped>
.g-textarea {
  display: block;
  width: 100%;
  min-height: 84px;
  padding: 11px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--surface-inset);
  color: var(--fg-1);
  font-family: var(--font-sans);
  font-size: 13px;
  line-height: 1.7;
  resize: vertical;
  outline: none;
  transition:
    border-color var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out);
}

.g-textarea::placeholder {
  color: var(--fg-4);
}

.g-textarea:hover {
  border-color: var(--line-3);
}

.g-textarea:focus {
  border-color: rgba(var(--sakura-rgb) / 0.65);
  box-shadow: 0 0 0 3px rgba(var(--sakura-rgb) / 0.1);
  background: var(--surface-card);
}

.g-textarea:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.g-textarea--mono {
  font-family: var(--font-mono);
  font-size: 12.5px;
  line-height: 1.75;
}
</style>
