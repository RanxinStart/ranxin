<script setup lang="ts">
import { ArrowUpRight, Copy } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppButton from "@/components/base/AppButton.vue";
import { copyText } from "@/lib/copyText";
import type { RuleDocumentSummary, RuleReadEdge, RuleReadEdgeKind } from "@/types/rules";

const props = defineProps<{
  selected: RuleDocumentSummary;
  documents: Map<string, RuleDocumentSummary>;
  peers: RuleReadEdge[];
}>();
const emit = defineEmits<{ locate: [id: string] }>();

const peerGroups = computed(() =>
  (["outgoing", "incoming"] as const).map((direction) => {
    const byDoc = new Map<string, RuleReadEdge[]>();
    for (const edge of props.peers) {
      if (
        direction === "outgoing" ? edge.from !== props.selected.id : edge.to !== props.selected.id
      )
        continue;
      const id = direction === "outgoing" ? edge.to : edge.from;
      const refs = byDoc.get(id) ?? [];
      refs.push(edge);
      byDoc.set(id, refs);
    }
    return { direction, groups: [...byDoc].map(([id, refs]) => ({ id, refs })) };
  }),
);
const kindLabels: Record<RuleReadEdgeKind, string> = {
  required: "明确指令",
  conditional: "条件入口",
  reference: "参考资料",
  navigation: "导航 / 回链",
  link: "正文引用",
};
const copyStatus = ref("");
watch(
  () => props.selected.id,
  () => {
    copyStatus.value = "";
  },
);
async function copyId() {
  const id = props.selected.id;
  const isCurrent = () => props.selected.id === id;
  const success = await copyText(id, isCurrent);
  if (isCurrent()) copyStatus.value = success ? `已复制 ${id}` : "复制失败，可手动选中 ID。";
}
</script>

<template>
  <aside
    v-if="selected"
    class="max-h-[42%] min-w-0 overflow-y-auto border-t border-line p-3 @min-[880px]:max-h-none @min-[880px]:w-72 @min-[880px]:shrink-0 @min-[880px]:border-t-0 @min-[880px]:border-l"
  >
    <h2 class="text-sm font-semibold">{{ selected.title }}</h2>
    <p class="my-1 break-all font-mono text-xs text-ink-soft">{{ selected.id }}</p>
    <div class="mb-1 flex flex-wrap gap-1">
      <AppButton size="sm" variant="secondary" @click="copyId"
        ><Copy :size="14" aria-hidden="true" />复制节点 ID</AppButton
      >
      <RouterLink :to="`/rules/${selected.id}`" class="btn-quiet text-xs"
        >打开规则<ArrowUpRight :size="14" aria-hidden="true" /></RouterLink
      >
    </div>
    <p v-if="copyStatus" class="break-all text-xs text-accent" role="status">
      {{ copyStatus }}
    </p>
    <p class="mt-2 text-xs leading-5 text-ink-soft">
      引用线来自 Markdown 原文链接，不等于必读依赖；需按原文适用范围和触发条件判断。
    </p>
    <template v-for="bucket in peerGroups" :key="bucket.direction">
      <h3 class="mt-4 text-xs font-semibold">
        {{ bucket.direction === "outgoing" ? "引用的文档" : "被哪些文档引用" }} ·
        {{ bucket.groups.length }}
      </h3>
      <p v-if="!bucket.groups.length" class="mt-1 text-xs text-ink-soft">无已登记文档引用</p>
      <ul class="mt-1 divide-y divide-line">
        <li v-for="group in bucket.groups" :key="group.id" class="space-y-1 py-2">
          <button
            type="button"
            class="text-left text-xs font-medium text-accent hover:underline"
            @click="emit('locate', group.id)"
          >
            {{ documents.get(group.id)?.title }}
          </button>
          <div
            v-for="(edge, index) in group.refs"
            :key="index"
            class="space-y-0.5 text-[11px] text-ink-soft"
          >
            <p>
              <span class="mr-1 rounded bg-surface px-1 py-0.5">{{
                kindLabels[edge.kind ?? "link"]
              }}</span>{{ edge.context || edge.label }}
            </p>
            <code v-if="edge.anchor" class="block break-all">#{{ edge.anchor }}</code>
            <details v-if="edge.excerpt">
              <summary class="cursor-pointer text-ink-soft">原文引用</summary>
              <p class="mt-1 whitespace-pre-wrap break-words">{{ edge.excerpt }}</p>
            </details>
          </div>
        </li>
      </ul>
    </template>
  </aside>
</template>
