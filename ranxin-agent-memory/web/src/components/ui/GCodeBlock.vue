<template>
  <div class="g-code">
    <div v-if="label || copyable" class="g-code__bar">
      <span class="g-code__label">{{ label }}</span>
      <button v-if="copyable" type="button" class="g-code__copy" :class="{ 'is-done': copied }" @click="copy">
        <RIcon :icon="copied ? CheckmarkOutline : CopyOutline" :size="12" />
        {{ copied ? '已复制' : '复制' }}
      </button>
    </div>
    <pre class="g-code__body" :style="maxHeight ? { maxHeight, overflowY: 'auto' } : undefined"><code>{{ code }}</code></pre>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import RIcon from '@/components/RIcon.vue'
import { CheckmarkOutline, CopyOutline } from '@vicons/ionicons5'

const props = withDefaults(defineProps<{
  code: string
  label?: string
  copyable?: boolean
  maxHeight?: string
}>(), {
  label: '',
  copyable: false,
  maxHeight: '',
})

const copied = ref(false)

const writeClipboard = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    document.body.removeChild(area)
  }
}

const copy = async () => {
  await writeClipboard(props.code)
  copied.value = true
  window.setTimeout(() => {
    copied.value = false
  }, 1800)
}
</script>

<style scoped>
.g-code {
  /* 代码块永远在深色底上，因此把前景变量重置回深底语境，
     使它放在纸面（paper-scope）里也不会变成深字配深底 */
  --fg-1: #edeaf4;
  --fg-2: #b3aec6;
  --fg-3: #7c7893;
  --fg-4: #55516a;
  --line-1: rgba(237, 234, 244, 0.07);
  --line-2: rgba(237, 234, 244, 0.12);
  --line-3: rgba(237, 234, 244, 0.2);
  --sakura: #ffb7c5;
  --sakura-rgb: 255 183 197;
  --ok: #7fbf9a;
  --ok-rgb: 127 191 154;

  position: relative;
  border: 1px solid var(--line-1);
  border-radius: var(--r-md);
  background: #070b15;
  overflow: hidden;
}

.g-code__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 10px 7px 14px;
  border-bottom: 1px solid var(--line-1);
  background: rgba(237, 234, 244, 0.015);
}

.g-code__label {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.g-code__copy {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 3px 8px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-xs);
  background: transparent;
  color: var(--fg-3);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: color var(--dur-1) var(--ease-out), border-color var(--dur-1) var(--ease-out);
}

.g-code__copy:hover {
  color: var(--sakura);
  border-color: rgba(var(--sakura-rgb) / 0.45);
}

.g-code__copy.is-done {
  color: var(--ok);
  border-color: rgba(var(--ok-rgb) / 0.4);
}

.g-code__body {
  margin: 0;
  padding: 13px 15px;
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.75;
  color: var(--fg-2);
  white-space: pre-wrap;
  word-break: break-all;
  tab-size: 2;
}
</style>
