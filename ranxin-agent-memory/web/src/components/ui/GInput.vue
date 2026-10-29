<template>
  <div class="g-input" :class="{ 'is-disabled': disabled, 'g-input--mono': mono }">
    <RIcon v-if="icon" :icon="icon" :size="14" class="g-input__icon" />
    <input
      ref="inputEl"
      :value="modelValue"
      :disabled="disabled"
      :type="type"
      v-bind="$attrs"
      @input="onInput"
    />
    <button
      v-if="clearable && modelValue"
      type="button"
      class="g-input__clear"
      aria-label="清空"
      @click="clear"
    >
      <RIcon :icon="CloseOutline" :size="12" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import RIcon from '@/components/RIcon.vue'
import { CloseOutline } from '@vicons/ionicons5'

defineOptions({ inheritAttrs: false })

withDefaults(defineProps<{
  modelValue: string
  type?: string
  mono?: boolean
  clearable?: boolean
  disabled?: boolean
  icon?: unknown
}>(), {
  type: 'text',
  mono: false,
  clearable: false,
  disabled: false,
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const inputEl = ref<HTMLInputElement | null>(null)

const onInput = (event: Event) => {
  emit('update:modelValue', (event.target as HTMLInputElement).value)
}

const clear = () => {
  emit('update:modelValue', '')
  inputEl.value?.focus()
}
</script>

<style scoped>
.g-input {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  height: 36px;
  padding: 0 11px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--surface-inset);
  transition:
    border-color var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out);
}

.g-input:hover {
  border-color: var(--line-3);
}

.g-input:focus-within {
  border-color: rgba(var(--sakura-rgb) / 0.65);
  box-shadow: 0 0 0 3px rgba(var(--sakura-rgb) / 0.1);
  background: var(--surface-card);
}

.g-input.is-disabled {
  opacity: 0.5;
  pointer-events: none;
}

.g-input input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--fg-1);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.4;
  outline: none;
}

.g-input--mono input {
  font-family: var(--font-mono);
  font-size: 12.5px;
  letter-spacing: 0.01em;
}

.g-input__icon {
  flex-shrink: 0;
  color: var(--fg-3);
}

.g-input__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: var(--r-pill);
  background: transparent;
  color: var(--fg-3);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), background-color var(--dur-1) var(--ease-out);
}

.g-input__clear:hover {
  color: var(--sakura);
  background: rgba(var(--sakura-rgb) / 0.12);
}
</style>
