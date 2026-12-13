<template>
  <Listbox
    :model-value="modelValue"
    :disabled="disabled"
    @update:model-value="(value: string) => $emit('update:modelValue', value)"
  >
    <div class="g-select" :class="{ 'is-disabled': disabled }">
      <ListboxButton class="g-select__button" :class="`g-select__button--${size}`">
        <span class="g-select__value" :class="{ 'is-placeholder': !selectedLabel }">
          {{ selectedLabel || placeholder }}
        </span>
        <svg class="g-select__chevron" viewBox="0 0 12 12" aria-hidden="true">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </ListboxButton>

      <Transition
        enter-active-class="transition duration-150 ease-out"
        enter-from-class="opacity-0 -translate-y-1"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition duration-100 ease-in"
        leave-from-class="opacity-100 translate-y-0"
        leave-to-class="opacity-0 -translate-y-1"
      >
        <ListboxOptions class="g-select__panel focus:outline-none">
          <ListboxOption
            v-for="opt in options"
            :key="opt.value"
            :value="opt.value"
            v-slot="{ active, selected }"
          >
            <li class="g-select__option" :class="{ 'is-active': active, 'is-selected': selected }">
              <span class="truncate">{{ opt.label }}</span>
              <svg v-if="selected" class="g-select__check" viewBox="0 0 12 12" aria-hidden="true">
                <path d="M2 6.4 4.6 9 10 3.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </li>
          </ListboxOption>
          <li v-if="options.length === 0" class="g-select__empty">暂无可选项</li>
        </ListboxOptions>
      </Transition>
    </div>
  </Listbox>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { Listbox, ListboxButton, ListboxOptions, ListboxOption } from '@headlessui/vue'

export interface SelectOption {
  value: string
  label: string
}

const props = withDefaults(defineProps<{
  modelValue: string
  options: SelectOption[]
  placeholder?: string
  size?: 'sm' | 'md'
  disabled?: boolean
}>(), {
  placeholder: '请选择',
  size: 'md',
  disabled: false,
})

defineEmits<{
  'update:modelValue': [value: string]
}>()

const selectedLabel = computed(() => {
  const hit = props.options.find(opt => opt.value === props.modelValue)
  return hit ? hit.label : ''
})
</script>

<style scoped>
.g-select {
  position: relative;
  min-width: 0;
}

.g-select.is-disabled {
  opacity: 0.45;
  pointer-events: none;
}

.g-select__button {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  padding: 0 30px 0 11px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-md);
  background: var(--surface-inset);
  color: var(--fg-1);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  outline: none;
  transition:
    border-color var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out);
}

.g-select__button--md {
  height: 36px;
  font-size: 13px;
}

.g-select__button--sm {
  height: 30px;
  font-size: 12px;
  border-radius: var(--r-sm);
}

.g-select__button:hover {
  border-color: var(--line-3);
}

.g-select__button[aria-expanded='true'] {
  border-color: rgba(var(--sakura-rgb) / 0.65);
  box-shadow: 0 0 0 3px rgba(var(--sakura-rgb) / 0.1);
  background: var(--surface-card);
}

.g-select__value {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.g-select__value.is-placeholder {
  color: var(--fg-4);
}

.g-select__chevron {
  position: absolute;
  right: 10px;
  width: 12px;
  height: 12px;
  color: var(--fg-3);
  transition: transform var(--dur-2) var(--ease-out);
}

.g-select__button[aria-expanded='true'] .g-select__chevron {
  transform: rotate(180deg);
  color: var(--sakura);
}

.g-select__panel {
  position: absolute;
  z-index: 40;
  left: 0;
  right: 0;
  margin-top: 6px;
  max-height: 260px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--line-3);
  border-radius: var(--r-md);
  background: var(--surface-raised);
  box-shadow: var(--shadow-3);
  list-style: none;
}

.g-select__option {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: var(--r-sm);
  font-size: 13px;
  color: var(--fg-2);
  cursor: pointer;
  transition: background-color var(--dur-1) var(--ease-out), color var(--dur-1) var(--ease-out);
}

.g-select__option.is-active {
  background: rgba(var(--sakura-rgb) / 0.1);
  color: var(--fg-1);
}

.g-select__option.is-selected {
  color: var(--sakura);
}

.g-select__option span {
  flex: 1;
  min-width: 0;
}

.g-select__check {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  color: var(--sakura);
}

.g-select__empty {
  padding: 10px;
  font-size: 12px;
  color: var(--fg-4);
  text-align: center;
}
</style>
