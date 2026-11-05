<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { EditorView, basicSetup } from 'codemirror'
import { yaml } from '@codemirror/lang-yaml'

const props = withDefaults(
  defineProps<{
    modelValue: string
    readonly?: boolean
    minHeight?: string
  }>(),
  { readonly: false, minHeight: '420px' }
)

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const host = ref<HTMLDivElement | null>(null)
let view: EditorView | null = null

onMounted(() => {
  if (!host.value) return
  view = new EditorView({
    doc: props.modelValue,
    parent: host.value,
    extensions: [
      basicSetup,
      yaml(),
      EditorView.editable.of(!props.readonly),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          emit('update:modelValue', update.state.doc.toString())
        }
      }),
      EditorView.theme({
        '&': { fontSize: '13px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
        '.cm-content': { padding: '12px 0' },
        '.cm-gutters': { backgroundColor: 'rgba(255,255,255,0.45)', border: 'none' },
        '.cm-scroller': { lineHeight: '1.55' },
      }),
    ],
  })
})

watch(
  () => props.modelValue,
  (value) => {
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      })
    }
  }
)

onBeforeUnmount(() => {
  view?.destroy()
  view = null
})
</script>

<template>
  <div
    ref="host"
    class="w-full overflow-hidden rounded-2xl border border-white/60 bg-white/60 backdrop-blur-md shadow-inner"
    :style="{ minHeight }"
  />
</template>
