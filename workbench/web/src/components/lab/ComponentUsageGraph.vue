<script setup lang="ts">
import { Code2, Component, Layers3 } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkCard from "@/components/ui/NodeLinkCard.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import {
  componentName,
  isEntryView,
  type UsageIndex,
  usageHeaderHeight,
  usageNodeWidth,
  usageScene,
} from "@/lib/componentUsage";

const props = defineProps<{
  index: UsageIndex;
  root: string;
  depth: number;
  label: string;
  labels?: Record<string, string>;
}>();
const emit = defineEmits<{ select: [path: string] }>();
const focus = ref("");
watch(
  () => props.root,
  () => {
    focus.value = "";
  },
);
const scene = computed(() => usageScene(props.index, props.root, props.depth, focus.value));
const position = () => {
  const node = scene.value.positions.get(focus.value || props.root);
  return node && { x: node.x, y: node.y, w: usageNodeWidth, h: node.height };
};
function choose(path: string) {
  focus.value = path;
  emit("select", path);
}
</script>
<template>
  <NodeLinkCanvas
    :scene="scene"
    :context="root"
    :label="label"
    :selected-box="position"
    :min-fit="0.52"
    @escape="focus = ''"
  >
    <template #edges>
      <path
        v-for="edge in scene.wires"
        :key="edge.key"
        :d="edge.path"
        fill="none"
        stroke="currentColor"
        :stroke-width="edge.members.includes(focus) ? 2 : 1.25"
        :class="edge.members.includes(focus) ? 'text-accent' : 'text-ink-soft/40'"
        :stroke-dasharray="edge.backward ? '5 4' : undefined"
      />
    </template>
    <NodeLinkGroup
      v-for="group in scene.groups"
      :key="group.key"
      :columns="group.columns"
      :x="group.x"
      :y="group.y"
      :width="group.width"
      :height="group.height"
    />
    <NodeLinkCard
      v-for="node in scene.nodes"
      :key="node.path"
      :x="node.x"
      :y="node.y"
      :width="usageNodeWidth"
      :height="node.height"
      :active="focus === node.path"
      :clip="true"
      :data-usage-node="node.path"
    >
      <button
        type="button"
        :title="node.path"
        :aria-expanded="focus === node.path"
        class="flex min-w-0 w-full items-center gap-2.5 px-2.5 text-left hover:text-accent focus-visible:outline-accent"
        :class="node.depth === 0 ? 'bg-accent-soft/75' : 'bg-paper/60'"
        :style="{ height: `${usageHeaderHeight - 2}px` }"
        @click="choose(node.path)"
      >
        <span class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"
          ><component
            :is="node.depth === 0 ? Component : isEntryView(node.path) ? Layers3 : Code2"
            :size="17"
          /></span
        >
        <span class="min-w-0"
          ><strong class="block truncate text-[13px]">{{
            labels?.[node.path] ?? componentName(node.path)
          }}</strong>
          <span class="block truncate text-[10px] text-ink-soft">{{
            node.depth === 0
              ? "当前组件"
              : isEntryView(node.path)
                ? "应用页面"
                : node.depth === 1
                  ? "直接引用"
                  : "间接引用"
          }}</span>
        </span>
      </button>
      <div v-if="focus === node.path" class="px-3 py-1.5 text-xs text-ink-soft">
        <p class="line-clamp-2 break-all">{{ node.path }}</p>
      </div>
    </NodeLinkCard>
    <template #overlay>
      <p
        class="pointer-events-none absolute bottom-2 left-2 max-w-[50%] rounded-lg border border-line bg-surface/90 px-2 py-1 text-[10px] text-ink-soft"
      >
        被引用 → 引用方 · {{ scene.nodes.length }} 个可见节点<span v-if="scene.hidden">
          · {{ scene.hidden }} 个在更深层</span
        >
      </p>
    </template>
  </NodeLinkCanvas>
</template>
