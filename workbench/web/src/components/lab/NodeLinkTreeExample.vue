<script setup lang="ts">
import { Box, ChevronRight, FileText, Folder, Network } from "@lucide/vue";
import { computed, ref } from "vue";
import AppButton from "@/components/base/AppButton.vue";
import NodeLinkCanvas from "@/components/ui/NodeLinkCanvas.vue";
import NodeLinkCard from "@/components/ui/NodeLinkCard.vue";
import NodeLinkGroup from "@/components/ui/NodeLinkGroup.vue";
import { nodeLinkCurve } from "@/components/ui/nodeLinkGeometry";
import {
  focusNodeLinkTree,
  initialNodeLinkTree,
  layoutNodeLinkTree,
  type NodeLinkTreeNode,
  toggleNodeLinkTree,
} from "@/components/ui/nodeLinkTree";

interface ExampleNode extends NodeLinkTreeNode<ExampleNode> {
  title: string;
  label: string;
  detail: string;
  kind: "root" | "folder" | "file";
}

const files: ExampleNode[] = [
  { key: "summary", title: "作品说明.md", label: "文档", detail: "展示作品背景与使用入口。" },
  { key: "poster", title: "作品封面.png", label: "图片", detail: "用于作品概览的代表图。" },
  { key: "clip", title: "演示片段.mp4", label: "视频", detail: "记录效果和交互流程。" },
  { key: "sample", title: "交互示例.html", label: "网页", detail: "用于预览交互和页面布局。" },
].map<ExampleNode>((file) => ({ ...file, children: [], kind: "file" }));
const resources: ExampleNode = {
  key: "resources",
  title: "已登记资源",
  label: "资源文件夹",
  detail: "同一组的末级节点采用紧凑排列。",
  kind: "folder",
  children: files,
};
const root: ExampleNode = {
  key: "root",
  title: "演示项目",
  label: "示例数据",
  detail: "聚焦节点只展开当前支线，不改变画布视角。",
  kind: "root",
  children: [
    resources,
    {
      key: "notes",
      title: "项目约定",
      label: "文件夹",
      detail: "用于演示切换焦点后保留已展开支线。",
      kind: "folder",
      children: [
        {
          key: "readme",
          title: "目录说明.md",
          label: "文档",
          detail: "这里没有任何真实项目资源。",
          kind: "file",
          children: [],
        },
      ],
    },
  ],
};
const icons = { root: Network, folder: Folder, file: FileText };
const nodeWidth = 215;
const headHeight = 56;
const initial = () => initialNodeLinkTree(root, ["summary"]);
const state = ref(initial());
const scene = computed(() =>
  layoutNodeLinkTree(root, state.value, [], {
    nodeWidth,
    headHeight,
    groupLeaf: (node) => node.kind === "file",
    expandedHeight: () => 106,
  }),
);
const wires = computed(() => [
  ...scene.value.ownership.map(({ from, to }) => ({
    key: to.node.key,
    d: nodeLinkCurve(
      { x: from.x + nodeWidth, y: from.y + headHeight / 2 },
      { x: to.x, y: to.y + headHeight / 2 },
    ),
  })),
  ...scene.value.leafGroups.map((group) => ({
    key: `files:${group.parent.node.key}`,
    d: nodeLinkCurve(
      { x: group.parent.x + nodeWidth, y: group.parent.y + headHeight / 2 },
      { x: group.x, y: group.y + 12 + headHeight / 2 },
    ),
  })),
]);
function focus(node: ExampleNode) {
  state.value = focusNodeLinkTree(state.value, node);
}
function focusFromTab(event: FocusEvent, node: ExampleNode) {
  if (event.target instanceof HTMLElement && event.target.matches(":focus-visible")) focus(node);
}
</script>

<template>
  <section
    class="flex min-h-64 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line"
    aria-label="NodeLink 标准树示例"
  >
    <div
      class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2"
    >
      <div class="flex min-w-0 items-center gap-2 text-xs">
        <Box :size="15" class="shrink-0 text-accent" aria-hidden="true" />
        <span class="font-semibold">标准树示例</span>
        <span class="text-ink-soft">演示数据 · 聚焦展开，按钮折叠</span>
      </div>
      <AppButton size="sm" variant="ghost" @click="state = initial()">恢复示例展开</AppButton>
    </div>
    <NodeLinkCanvas
      label="演示项目节点图，拖动平移、滚轮缩放"
      :scene="scene"
      context="component-lab:standard-tree"
      :min-fit="0.52"
      @escape="state = { ...state, focused: null }"
    >
      <template #edges>
        <path
          v-for="wire in wires"
          :key="wire.key"
          :d="wire.d"
          fill="none"
          stroke="currentColor"
          stroke-width="1.35"
          class="text-ink-soft/45"
        />
      </template>
      <NodeLinkGroup
        v-for="group in scene.leafGroups"
        :key="group.parent.node.key"
        :columns="group.columns"
        :x="group.x"
        :y="group.y"
        :width="group.width"
        :height="group.height"
      />
      <NodeLinkCard
        v-for="pos in scene.nodes"
        :key="pos.node.key"
        :x="pos.x"
        :y="pos.y"
        :width="nodeWidth"
        :height="pos.height"
        :active="state.focused === pos.node.key"
        clip
      >
        <div class="flex h-[54px] min-w-0 items-center bg-paper/60">
          <button
            type="button"
            class="flex h-full min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left outline-offset-[-2px] hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
            :aria-expanded="state.focused === pos.node.key"
            @click="focus(pos.node)"
            @focus="focusFromTab($event, pos.node)"
          >
            <span
              class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent"
            >
              <component :is="icons[pos.node.kind]" :size="16" aria-hidden="true" />
            </span>
            <span class="min-w-0">
              <strong class="block truncate text-[13px]">{{ pos.node.title }}</strong>
              <span class="block truncate text-[10px] text-ink-soft">{{ pos.node.label }}</span>
            </span>
          </button>
          <button
            v-if="pos.node.children.length"
            type="button"
            class="mr-2 grid size-7 shrink-0 place-items-center rounded-lg border border-line/80 bg-surface text-ink-soft hover:text-accent"
            :aria-label="
              (state.open.has(pos.node.key) ? '收起子节点：' : '展开子节点：') + pos.node.title
            "
            :aria-expanded="state.open.has(pos.node.key)"
            @click="state = toggleNodeLinkTree(state, pos.node)"
          >
            <ChevronRight
              :size="14"
              aria-hidden="true"
              class="motion-safe:transition-transform motion-safe:duration-200"
              :class="{ 'rotate-90': state.open.has(pos.node.key) }"
            />
          </button>
        </div>
        <Transition
          enter-active-class="motion-safe:transition-opacity motion-safe:duration-200"
          leave-active-class="motion-safe:transition-opacity motion-safe:duration-150"
          enter-from-class="opacity-0"
          leave-to-class="opacity-0"
        >
          <p
            v-if="state.focused === pos.node.key"
            class="line-clamp-2 border-t border-line px-2.5 py-2 text-xs leading-4 text-ink-soft"
          >
            {{ pos.node.detail }}
          </p>
        </Transition>
      </NodeLinkCard>
    </NodeLinkCanvas>
  </section>
</template>
