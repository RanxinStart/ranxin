<script setup lang="ts">
import type { BuiltinPromptId } from "@shared/prompt-templates";
import { computed, inject, type Ref } from "vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { managementRequest } from "@/components/services/api";
import { renderPrompt } from "@/lib/promptTemplates";

const props = defineProps<{
  action: Extract<BuiltinPromptId, `automation-${string}`>;
  label: string;
  item?: { id: string; revision?: number };
}>();
const root = inject<Ref<string>>("automationRoot");
const instruction = computed(() =>
  managementRequest(
    renderPrompt(props.action, {
      标识: props.item?.id ?? "",
      版本: String(props.item?.revision ?? ""),
    }),
    root?.value ?? "",
  ),
);
</script>
<template>
  <CopyInstruction
    :label="label"
    :instruction="instruction"
    button-class="btn-quiet inline-flex items-center gap-1 px-2 py-1 text-xs"
  />
</template>
