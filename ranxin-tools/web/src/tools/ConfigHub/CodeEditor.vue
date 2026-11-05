<script setup lang="ts">
import { json } from "@codemirror/lang-json";
import { yaml } from "@codemirror/lang-yaml";
import { basicSetup, EditorView } from "codemirror";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

const props = withDefaults(
  defineProps<{
    modelValue: string;
    language?: "yaml" | "json";
    readonly?: boolean;
    height?: string; // 'auto' 表示由父级 flex 分配高度
  }>(),
  { language: "yaml", readonly: false, height: "420px" },
);

const emit = defineEmits<(e: "update:modelValue", value: string) => void>();

const host = ref<HTMLDivElement | null>(null);
let view: EditorView | null = null;

function languageExtension() {
  return props.language === "json" ? json() : yaml();
}

function createView(doc: string) {
  if (!host.value) return;
  view?.destroy();
  view = new EditorView({
    doc,
    parent: host.value,
    extensions: [
      basicSetup,
      languageExtension(),
      EditorView.editable.of(!props.readonly),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          emit("update:modelValue", update.state.doc.toString());
        }
      }),
      EditorView.theme(
        {
          "&": {
            height: "100%",
            fontSize: "13px",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            color: "var(--color-moon)",
          },
          ".cm-content": { padding: "12px 0", caretColor: "var(--color-gold)" },
          ".cm-gutters": {
            backgroundColor: "rgba(232,230,240,0.04)",
            color: "rgba(232,230,240,0.35)",
            border: "none",
          },
          ".cm-activeLine": { backgroundColor: "rgba(232,230,240,0.04)" },
          ".cm-activeLineGutter": { backgroundColor: "rgba(232,230,240,0.06)" },
          ".cm-selectionBackground, &.cm-focused .cm-selectionBackground": {
            backgroundColor: "rgba(212,175,55,0.2)",
          },
          ".cm-scroller": { lineHeight: "1.55", overflow: "auto" },
        },
        { dark: true },
      ),
    ],
  });
}

onMounted(() => createView(props.modelValue));

watch(
  () => props.language,
  () => createView(props.modelValue),
);

watch(
  () => props.modelValue,
  (value) => {
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      });
    }
  },
);

onBeforeUnmount(() => {
  view?.destroy();
  view = null;
});
</script>

<template>
  <div
    ref="host"
    class="w-full overflow-hidden rounded-[3px] border border-gold-line bg-[rgba(232,230,240,0.03)] backdrop-blur-md shadow-inner"
    :style="height === 'auto' ? undefined : { height }"
  />
</template>
