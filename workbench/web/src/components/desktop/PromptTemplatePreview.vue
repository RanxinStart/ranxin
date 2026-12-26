<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { fillPrompt, type PromptDefinition } from "@shared/prompt-templates";
import { computed, inject, type Ref, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import CopyInstruction from "@/components/project/CopyInstruction.vue";
import { managementRequest, useServices, withDesktopEndpoint } from "@/components/services/api";
import type { ProjectMap } from "@/types/map";

const props = defineProps<{
  body: string;
  definition?: PromptDefinition;
  variables: readonly string[];
  valid: boolean;
}>();
const project = inject<Ref<string>>("v5Project", ref(""));
const map = inject<Ref<ProjectMap | undefined>>("v5Map", ref());
const { data } = useServices();
const currentProject = computed(() => map.value?.nodes.find((item) => item.dir === project.value));
const values = ref<Record<string, string>>({
  项目名称: currentProject.value?.name ?? "",
  项目目录: currentProject.value ? JSON.stringify(currentProject.value.dir) : "",
  仓库目录: data.value.repositoryRoot ?? "",
});
const canCopy = computed(
  () => props.valid && props.variables.every((name) => !!values.value[name]?.trim()),
);
const preview = computed(() => {
  const def = props.definition;
  const output = [
    fillPrompt(
      props.body,
      Object.fromEntries(Object.entries(values.value).filter(([, value]) => !!value)),
    ),
    def?.fixedSuffix,
  ]
    .filter(Boolean)
    .join("\n");
  if (!def) return output;
  const root = data.value.repositoryRoot;
  if (
    def.id.startsWith("project-") ||
    def.id.startsWith("service-") ||
    def.id.startsWith("automation-")
  )
    return withDesktopEndpoint(managementRequest(output, root));
  if (def.id === "queue-claim" || def.id === "queue-order")
    return withDesktopEndpoint([output, root ? `仓库：${root}` : ""].filter(Boolean).join("\n"));
  if (def.id === "queue-discover") return withDesktopEndpoint(output);
  return output;
});
</script>
<template>
  <div class="space-y-3">
    <div>
      <h4 class="text-sm font-semibold">实际复制内容</h4>
      <p class="mt-1 text-xs leading-5 text-ink-soft">
        使用当前模板和下方示例值生成预览，不修改保存的模板。
      </p>
    </div>
    <div
      v-if="props.variables.length"
      class="space-y-2 rounded-xl border border-line bg-paper/50 p-3"
    >
      <h5 class="text-xs font-medium">预览变量</h5>
      <label v-for="name in props.variables" :key="name" class="block text-xs text-ink-soft">
        {{ name }}
        <textarea
          v-model="values[name]"
          class="field mt-1 min-h-9 w-full resize-y text-xs"
          rows="1"
          :aria-label="'预览变量 ' + name"
          placeholder="填写预览值"
        />
      </label>
    </div>
    <div class="overflow-hidden rounded-xl border border-line">
      <header
        class="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper/60 px-3 py-2"
      >
        <span class="text-xs font-medium">生成结果</span>
        <CopyInstruction
          v-if="canCopy"
          label="复制预览"
          :instruction="preview"
          :include-desktop-endpoint="false"
        />
        <AppButton v-else size="sm" disabled><Copy :size="14" />复制预览</AppButton>
      </header>
      <pre
        class="min-h-24 whitespace-pre-wrap break-words p-3 font-sans text-sm leading-6"
      >{{ preview || "填写有效模板后生成预览。" }}</pre>
    </div>
    <p v-if="!canCopy && props.variables.length" class="text-xs text-ink-soft">
      填写全部变量且正文有效后即可复制。
    </p>
    <p v-if="props.definition?.note" class="text-xs leading-5 text-ink-soft">
      {{ props.definition.note }}
    </p>
    <p v-if="props.definition?.fixedSuffix" class="rounded-lg bg-paper p-3 text-xs text-ink-soft">
      任务边界和规则引用由工作台固定补充，不随模板改写。
    </p>
  </div>
</template>
