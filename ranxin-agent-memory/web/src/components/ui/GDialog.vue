<template>
  <Teleport to="body">
    <Transition name="gdlg">
      <div v-if="show" class="g-dialog" role="dialog" aria-modal="true">
        <div class="g-dialog__veil" @click="onVeil" />

        <div
          class="g-dialog__panel"
          :class="[
            `g-dialog__panel--${size}`,
            tone === 'paper' ? 'paper-scope g-dialog__panel--paper' : '',
          ]"
        >
          <header v-if="title || $slots.header" class="g-dialog__header">
            <div class="g-dialog__heading">
              <slot name="header">
                <h2 class="g-dialog__title">{{ title }}</h2>
              </slot>
            </div>
            <button
              v-if="closable"
              type="button"
              class="g-dialog__close"
              aria-label="关闭"
              @click="close"
            >
              <svg viewBox="0 0 14 14" aria-hidden="true">
                <path d="M3 3l8 8M11 3l-8 8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
              </svg>
            </button>
          </header>

          <div class="g-dialog__body">
            <slot />
          </div>

          <footer v-if="$slots.footer" class="g-dialog__footer">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue'

const props = withDefaults(defineProps<{
  show: boolean
  title?: string
  size?: 'sm' | 'md' | 'lg' | 'xl'
  tone?: 'dark' | 'paper'
  closable?: boolean
  closeOnVeil?: boolean
}>(), {
  title: '',
  size: 'md',
  tone: 'dark',
  closable: true,
  closeOnVeil: true,
})

const emit = defineEmits<{
  'update:show': [value: boolean]
}>()

const close = () => emit('update:show', false)

const onVeil = () => {
  if (props.closeOnVeil) close()
}

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.stopPropagation()
    close()
  }
}

let locked = false

const lockScroll = () => {
  if (locked) return
  locked = true
  document.body.style.overflow = 'hidden'
}

const unlockScroll = () => {
  if (!locked) return
  locked = false
  document.body.style.overflow = ''
}

watch(
  () => props.show,
  (value) => {
    if (value) {
      lockScroll()
      document.addEventListener('keydown', onKeydown)
    } else {
      unlockScroll()
      document.removeEventListener('keydown', onKeydown)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  unlockScroll()
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.g-dialog {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.g-dialog__veil {
  position: absolute;
  inset: 0;
  background: rgba(4, 7, 14, 0.72);
  backdrop-filter: blur(6px);
}

.g-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  max-height: 88vh;
  border: 1px solid var(--line-3);
  border-radius: var(--r-xl);
  background: var(--surface-raised);
  box-shadow: var(--shadow-3);
  overflow: hidden;
}

/* 顶部一道退晕的樱粉，像夹在书里的丝带 */
.g-dialog__panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 1px;
  background: linear-gradient(90deg, rgba(var(--sakura-rgb) / 0.7), rgba(var(--sakura-rgb) / 0.15) 42%, transparent 80%);
  pointer-events: none;
  z-index: 1;
}

.g-dialog__panel--paper {
  background: var(--paper);
  border-color: var(--paper-line);
  color: var(--paper-fg-1);
}

.g-dialog__panel--sm {
  max-width: 440px;
}

.g-dialog__panel--md {
  max-width: 560px;
}

.g-dialog__panel--lg {
  max-width: 720px;
}

.g-dialog__panel--xl {
  max-width: 880px;
}

.g-dialog__header {
  display: flex;
  align-items: flex-start;
  gap: 16px;
  padding: 22px 24px 14px;
  flex-shrink: 0;
}

.g-dialog__heading {
  flex: 1;
  min-width: 0;
}

.g-dialog__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--fg-1);
}

.g-dialog__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  margin-top: -2px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--fg-3);
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), background-color var(--dur-1) var(--ease-out);
}

.g-dialog__close svg {
  width: 12px;
  height: 12px;
}

.g-dialog__close:hover {
  color: var(--fg-1);
  background: rgba(237, 234, 244, 0.07);
}

.g-dialog__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 24px 22px;
}

.g-dialog__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex-shrink: 0;
  padding: 14px 24px 18px;
  border-top: 1px solid var(--line-1);
  background: rgba(0, 0, 0, 0.16);
}

.g-dialog__panel--paper .g-dialog__footer {
  background: rgba(34, 28, 46, 0.03);
}

/* 进出场 */
.gdlg-enter-active {
  transition: opacity var(--dur-2) var(--ease-out);
}

.gdlg-enter-active .g-dialog__panel {
  transition: transform var(--dur-2) var(--ease-out), opacity var(--dur-2) var(--ease-out);
}

.gdlg-leave-active {
  transition: opacity var(--dur-1) var(--ease-out);
}

.gdlg-leave-active .g-dialog__panel {
  transition: transform var(--dur-1) var(--ease-out), opacity var(--dur-1) var(--ease-out);
}

.gdlg-enter-from,
.gdlg-leave-to {
  opacity: 0;
}

.gdlg-enter-from .g-dialog__panel,
.gdlg-leave-to .g-dialog__panel {
  opacity: 0;
  transform: translateY(10px) scale(0.985);
}

@media (max-width: 640px) {
  .g-dialog {
    padding: 14px;
    align-items: flex-end;
  }

  .g-dialog__panel {
    max-height: 92vh;
  }

  .g-dialog__header {
    padding: 18px 18px 12px;
  }

  .g-dialog__body {
    padding: 0 18px 18px;
  }

  .g-dialog__footer {
    padding: 12px 18px 16px;
  }
}
</style>
