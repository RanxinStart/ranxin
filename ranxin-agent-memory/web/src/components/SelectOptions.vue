<template>
  <Listbox :model-value="modelValue" @update:model-value="$emit('update:modelValue', $event)">
    <div class="relative" :style="containerStyle">
      <ListboxButton :class="buttonClasses">
        <span class="block truncate">{{ displayText }}</span>
        <svg :class="chevronClasses" viewBox="0 0 20 20" fill="currentColor">
          <path fill-rule="evenodd" d="M10 3a.75.75 0 01.55.24l3.25 3.5a.75.75 0 11-1.1 1.02L10 4.852 7.3 7.76a.75.75 0 01-1.1-1.02l3.25-3.5A.75.75 0 0110 3z" />
        </svg>
      </ListboxButton>
      <transition leave-active-class="transition duration-100 ease-in" leave-from-class="opacity-100" leave-to-class="opacity-0">
        <ListboxOptions :class="optionsClasses">
          <ListboxOption v-for="opt in options" :key="opt.value" :value="opt.value" v-slot="{ active, selected }">
            <li :class="optionItemClasses(active)">
              <span :class="['block truncate', selected ? 'font-semibold' : '']">{{ opt.label }}</span>
              <span v-if="selected" class="absolute inset-y-0 right-0 flex items-center pr-3 text-[var(--color-primary)]">✓</span>
            </li>
          </ListboxOption>
        </ListboxOptions>
      </transition>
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
  variant?: 'default' | 'chip'
  width?: string
}>(), {
  placeholder: '',
  variant: 'default',
  width: '',
})

defineEmits<{
  'update:modelValue': [value: string]
}>()

const displayText = computed(() => {
  const selected = props.options.find(o => o.value === props.modelValue)
  return selected ? selected.label : props.placeholder
})

const containerStyle = computed(() => {
  if (!props.width) return undefined
  return { width: props.width }
})

const isChip = computed(() => props.variant === 'chip')

const buttonClasses = computed(() => {
  if (isChip.value) {
    return [
      'bg-transparent border-none text-[var(--color-text-primary)] text-xs',
      'outline-none cursor-pointer pr-4 min-w-[50px] max-w-[100px] text-left',
    ].join(' ')
  }
  return [
    'relative w-full rounded-lg bg-[var(--color-bg-input)] border border-[var(--color-border-pink)]',
    'py-1.5 pl-2.5 pr-8 text-left text-[13px] text-[var(--color-text-primary)]',
    'cursor-pointer outline-none transition-colors',
    'hover:border-[var(--color-border-pink-hover)] focus:border-[var(--color-primary)]',
  ].join(' ')
})

const chevronClasses = computed(() => {
  if (isChip.value) {
    return 'absolute right-0 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--color-secondary)] pointer-events-none'
  }
  return 'absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-secondary)] pointer-events-none'
})

const optionsClasses = computed(() => {
  const textSize = isChip.value ? 'text-xs' : 'text-[13px]'
  const minWidth = isChip.value ? 'min-w-[120px]' : ''
  return [
    'absolute z-10 mt-1 max-h-60 w-full overflow-auto rounded-lg',
    'bg-[var(--color-bg-input)] border border-[var(--color-border-pink)]',
    'py-1 shadow-xl outline-none',
    textSize,
    minWidth,
  ].join(' ')
})

const optionItemClasses = (active: boolean) => {
  return [
    'relative cursor-pointer select-none py-1.5 pl-3 pr-9',
    active ? 'bg-[var(--color-bg-pink-active)] text-[var(--color-primary-light)]' : 'text-[var(--color-text-primary)]',
  ].join(' ')
}
</script>
