<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    class="g-btn"
    :class="[`g-btn--${variant}`, `g-btn--${size}`, { 'g-btn--block': block, 'g-btn--icon': iconOnly }]"
  >
    <span v-if="loading" class="g-btn__spinner" aria-hidden="true" />
    <RIcon v-else-if="icon" :icon="icon" :size="iconSize" class="g-btn__icon" />
    <span v-if="!iconOnly" class="g-btn__label"><slot /></span>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import RIcon from '@/components/RIcon.vue'

const props = withDefaults(defineProps<{
  variant?: 'primary' | 'ghost' | 'quiet' | 'danger' | 'danger-solid'
  size?: 'sm' | 'md' | 'lg'
  type?: 'button' | 'submit' | 'reset'
  loading?: boolean
  disabled?: boolean
  block?: boolean
  icon?: unknown
  iconOnly?: boolean
}>(), {
  variant: 'ghost',
  size: 'md',
  type: 'button',
  loading: false,
  disabled: false,
  block: false,
  iconOnly: false,
})

const iconSize = computed(() => (props.size === 'sm' ? 13 : props.size === 'lg' ? 17 : 15))
</script>

<style scoped>
.g-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 36px;
  padding: 0 15px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.01em;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition:
    background-color var(--dur-2) var(--ease-out),
    border-color var(--dur-2) var(--ease-out),
    color var(--dur-2) var(--ease-out),
    box-shadow var(--dur-2) var(--ease-out),
    filter var(--dur-2) var(--ease-out),
    transform var(--dur-1) var(--ease-out);
}

.g-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.g-btn:not(:disabled):active {
  transform: translateY(1px);
}

.g-btn--block {
  display: flex;
  width: 100%;
}

/* ── 尺寸 ── */
.g-btn--sm {
  height: 30px;
  padding: 0 11px;
  font-size: 12px;
  border-radius: var(--r-sm);
}

.g-btn--lg {
  height: 44px;
  padding: 0 22px;
  font-size: 14px;
}

.g-btn--icon {
  padding: 0;
  width: 36px;
}

.g-btn--icon.g-btn--sm {
  width: 30px;
}

/* ── 主行动：樱粉实心，墨色字 ── */
.g-btn--primary {
  color: #211327;
  background: linear-gradient(180deg, #ffcbd6 0%, #f095aa 100%);
  box-shadow:
    0 12px 28px -18px rgba(var(--sakura-rgb) / 0.95),
    inset 0 1px 0 rgba(255, 255, 255, 0.5);
}

.g-btn--primary:not(:disabled):hover {
  filter: brightness(1.05);
  box-shadow:
    0 14px 32px -16px rgba(var(--sakura-rgb) / 1),
    inset 0 1px 0 rgba(255, 255, 255, 0.6);
}

/* ── 次级：描边透明底 ── */
.g-btn--ghost {
  color: var(--fg-2);
  border-color: var(--line-3);
  background: transparent;
}

.g-btn--ghost:not(:disabled):hover {
  color: var(--fg-1);
  border-color: rgba(var(--sakura-rgb) / 0.55);
  background: rgba(var(--sakura-rgb) / 0.06);
}

/* ── 第三级：纯文字 ── */
.g-btn--quiet {
  height: auto;
  padding: 4px 6px;
  color: var(--fg-3);
  background: transparent;
  border-radius: var(--r-sm);
  font-weight: 400;
}

.g-btn--quiet:not(:disabled):hover {
  color: var(--sakura);
  background: rgba(var(--sakura-rgb) / 0.08);
}

/* ── 危险：描边 ── */
.g-btn--danger {
  color: var(--alert);
  border-color: rgba(var(--alert-rgb) / 0.38);
  background: transparent;
}

.g-btn--danger:not(:disabled):hover {
  border-color: rgba(var(--alert-rgb) / 0.7);
  background: rgba(var(--alert-rgb) / 0.1);
}

/* ── 危险：实心确认 ── */
.g-btn--danger-solid {
  color: #fff5f5;
  background: linear-gradient(180deg, #e26a72 0%, #c5464f 100%);
  box-shadow: 0 12px 28px -18px rgba(var(--alert-rgb) / 0.9);
}

.g-btn--danger-solid:not(:disabled):hover {
  filter: brightness(1.06);
}

.g-btn__label {
  overflow: hidden;
  text-overflow: ellipsis;
}

.g-btn__icon {
  flex-shrink: 0;
}

.g-btn__spinner {
  width: 12px;
  height: 12px;
  flex-shrink: 0;
  border-radius: 50%;
  border: 1.5px solid currentColor;
  border-right-color: transparent;
  animation: g-btn-spin 0.7s linear infinite;
}

@keyframes g-btn-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
