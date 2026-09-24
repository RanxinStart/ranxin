<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

const open = defineModel<boolean>({ default: false })

const props = withDefaults(
  defineProps<{
    title?: string
    message?: string
    confirmText?: string
    cancelText?: string
    danger?: boolean
    loading?: boolean
  }>(),
  {
    title: '确认操作',
    message: '',
    confirmText: '确认',
    cancelText: '取消',
    danger: false,
    loading: false,
  },
)

const emit = defineEmits<{
  (e: 'confirm'): void
  (e: 'cancel'): void
}>()

function handleCancel() {
  if (props.loading) return
  open.value = false
  emit('cancel')
}

function handleConfirm() {
  if (props.loading) return
  emit('confirm')
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    handleCancel()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      @click.self="handleCancel"
    >
      <div class="w-full max-w-md bg-rx-panel border border-rx-border rounded-xl shadow-2xl">
        <div class="px-5 py-4 border-b border-rx-border">
          <h3 class="text-base font-semibold text-rx-text">{{ title }}</h3>
        </div>
        <div class="px-5 py-4 text-sm text-rx-text-secondary">{{ message }}</div>
        <div class="flex justify-end gap-3 px-5 py-4 border-t border-rx-border">
          <button
            class="px-4 py-2 rounded-lg border border-rx-border hover:bg-white/5 disabled:opacity-50"
            :disabled="loading"
            @click="handleCancel"
          >
            {{ cancelText }}
          </button>
          <button
            class="px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
            :class="
              danger
                ? 'bg-rx-danger hover:bg-rx-danger/90 text-white'
                : 'bg-rx-primary hover:bg-rx-primary-hover text-white'
            "
            :disabled="loading"
            @click="handleConfirm"
          >
            {{ loading ? '处理中...' : confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
