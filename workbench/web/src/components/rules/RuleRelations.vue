<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import { nodeLinkCurve } from "@/components/ui/nodeLinkGeometry";
import { copyText } from "@/lib/copyText";

type RelationNode = { id: string; title: string; href?: string };
const props = defineProps<{
  center: RelationNode;
  related: readonly RelationNode[];
  centerLabel: string;
  relatedLabel: string;
}>();

const nodeWidth = 212;
const nodeHeight = 66;
const stride = 82;
const right = 332;
const left = 18;
const scene = computed(() => ({
  width: 562,
  height: 32 + Math.max(1, props.related.length) * stride,
}));
const nodes = computed(() => [
  {
    ...props.center,
    key: "center",
    label: props.centerLabel,
    x: left,
    y: (scene.value.height - nodeHeight) / 2,
  },
  ...props.related.map((node, index) => ({
    ...node,
    key: "related-" + node.id,
    label: props.relatedLabel,
    x: right,
    y: 24 + index * stride,
  })),
]);
const edges = computed(() => {
  const from = nodes.value[0];
  if (!from) return [];
  return nodes.value.slice(1).map((node) => ({
    key: node.key,
    path: nodeLinkCurve(
      { x: from.x + nodeWidth, y: from.y + nodeHeight / 2 },
      { x: node.x, y: node.y + nodeHeight / 2 },
    ),
  }));
});
const selection = ref("center");
const current = computed(
  () => nodes.value.find((node) => node.key === selection.value) ?? nodes.value[0],
);
const status = ref("");
watch(
  () => props.center.id,
  () => {
    selection.value = "center";
    status.value = "";
  },
);

function select(key: string) {
  selection.value = key;
  status.value = "";
}
function selectedBox() {
  const node = current.value;
  return node ? { x: node.x, y: node.y, w: nodeWidth, h: nodeHeight } : undefined;
}
async function copyId() {
  const node = current.value;
  if (!node) return;
  const isCurrent = () => current.value === node;
  const ok = await copyText(node.id, isCurrent);
  if (isCurrent())
    status.value = ok ? `已复制 ID · ${node.id}` : "复制失败，可选中下方 ID 手动复制。";
}
</script>

<template>
  <section class="min-w-0 space-y-2">
    <h2 class="text-sm font-semibold">规则的联系</h2>
    <p class="text-xs leading-5 text-ink-soft">
      连线表示已登记的规则与探索主题关联。选中节点即可复制 ID。
    </p>
    <div
      v-if="edges.length"
      class="flex min-w-0 overflow-hidden rounded-lg border border-line"
      :style="{ height: `clamp(15rem, ${scene.height}px, 24rem)` }"
    >
      <NodeLinkCanvas
        :scene="scene"
        :context="`${centerLabel}-${center.id}`"
        :selected-box="selectedBox"
        :min-fit="0.48"
        label="规则与探索主题关系图"
        show-locate
      >
        <template #edges>
          <path
            v-for="edge in edges"
            :key="edge.key"
            :d="edge.path"
            fill="none"
            stroke-width="2"
            :class="selection === edge.key ? 'stroke-accent' : 'stroke-line'"
          />
        </template>
        <button
          v-for="node in nodes"
          :key="node.key"
          type="button"
          :title="`${node.title} · ${node.id}`"
          :aria-pressed="selection === node.key"
          class="absolute z-10 flex flex-col items-start justify-center gap-0.5 rounded-lg border bg-surface px-3 text-left text-ink shadow-sm hover:border-accent focus-visible:outline-2 focus-visible:outline-accent"
          :class="selection === node.key ? 'border-accent bg-accent-soft' : 'border-line'"
          :style="{
            left: `${node.x}px`,
            top: `${node.y}px`,
            width: `${nodeWidth}px`,
            height: `${nodeHeight}px`,
          }"
          @pointerdown.stop
          @click="select(node.key)"
        >
          <span class="text-[11px] text-ink-soft">{{ node.label }}</span>
          <span class="line-clamp-2 break-all text-sm font-medium leading-tight">{{
            node.title
          }}</span>
        </button>
      </NodeLinkCanvas>
    </div>
    <p v-else class="text-xs text-ink-soft">此节点目前没有已登记的关联。</p>
    <div
      v-if="current"
      class="flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-3"
    >
      <div class="mr-auto min-w-0">
        <p class="text-xs font-medium">{{ current.label }} · {{ current.title }}</p>
        <code class="break-all text-xs text-ink-soft">{{ current.id }}</code>
      </div>
      <AppButton size="sm" variant="secondary" @click="copyId">
        <Copy :size="14" aria-hidden="true" />复制节点 ID
      </AppButton>
      <RouterLink
        v-if="current.href"
        :to="current.href"
        class="px-2 py-1 text-xs text-accent hover:underline"
        >打开节点 ↗</RouterLink
      >
    </div>
    <p v-if="status" class="break-all text-xs text-ink-soft" role="status">{{ status }}</p>
  </section>
</template>
