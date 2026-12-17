<script setup lang="ts">
import { onScopeDispose, ref } from "vue";
import { errorMessage } from "@/api";
import { type Change, patchOf, type Selection } from "@/apiWorkspace";
import GitFileDiff from "./GitFileDiff.vue";

const props = defineProps<{ change: Change; selection: Selection & { area: string } }>();
const emit = defineEmits<{ close: [] }>();
const patch = ref<{ lines: string[]; truncated: boolean }>();
const error = ref("");
let closed = false;
onScopeDispose(() => {
  closed = true;
});
if (!props.change.binary)
  void patchOf(props.selection, props.change.path).then(
    (result) => {
      if (!closed) patch.value = result;
    },
    (e: unknown) => {
      if (!closed) error.value = errorMessage(e);
    },
  );
</script>
<template>
  <GitFileDiff
    :change="change"
    :patch="patch"
    :error="error"
    @close="emit('close')"
    @keydown.esc.stop="emit('close')"
  />
</template>
