<script setup lang="ts">
import { FileCode2, FolderClosed, FolderOpen, GitPullRequest } from "@lucide/vue";
import { computed, toRef } from "vue";
import DiagramViewportControls from "@/components/ui/DiagramViewportControls.vue";
import { useMapViewport } from "@/composables/useMapViewport";
import { changedFileDiagram, nodeHeight, nodeWidth } from "@/lib/changedFileDiagram";

const props = defineProps<{
  paths: string[];
  selected: string;
  expanded: boolean;
  context: string;
  status: (path: string) => string;
}>();
const opened = defineModel<Set<string>>("opened", { required: true });
const emit = defineEmits<{ select: [path: string] }>();
const scene = computed(() => changedFileDiagram(props.paths, opened.value, props.expanded));
const { zoom, drag, transform, fit, scale, center, pan, shortcut } = useMapViewport(
  scene,
  toRef(props, "context"),
  {
    minFit: 0.55,
    preserveOnLayout: true,
    selectedBox: () => {
      const node =
        scene.value.nodes.find((item) => !item.folder && item.path === props.selected) ??
        scene.value.nodes[0];
      return node && { x: node.x, y: node.y, w: nodeWidth, h: nodeHeight };
    },
  },
);
function visit(node: (typeof scene.value.nodes)[number]) {
  if (!node.path) return;
  if (!node.folder) {
    emit("select", node.path);
    return;
  }
  const next = new Set(opened.value);
  if (next.has(node.path)) next.delete(node.path);
  else next.add(node.path);
  opened.value = next;
}

const wires = computed(() =>
  scene.value.edges.map(({ from, to }) => {
    const x = from.x + nodeWidth;
    const y = from.y + nodeHeight / 2;
    const a = to.x - 6;
    const b = to.y + nodeHeight / 2;
    return {
      id: to.id,
      path: `M ${x} ${y} C ${x + 30} ${y} ${a - 30} ${b} ${a} ${b}`,
      a,
      b,
      active: to.path === props.selected || !!(to.path && props.selected.startsWith(to.path + "/")),
    };
  }),
);
</script>
<template>
  <div class="relative min-h-0 flex-1 bg-paper">
    <section
      ref="surface"
      aria-label="变更文件节点图"
      class="map-grid absolute inset-0 overflow-hidden touch-none select-none bg-paper"
      :class="drag ? 'cursor-grabbing' : 'cursor-grab'"
      tabindex="-1"
      @pointerdown="pan"
      @keydown="shortcut"
    >
      <div
        data-diagram-stage
        class="absolute top-0 left-0 origin-top-left"
        :class="{ 'motion-safe:transition-transform motion-safe:duration-150': !drag }"
        :style="{ transform, width: scene.width + 'px', height: scene.height + 'px' }"
      >
        <svg
          aria-hidden="true"
          :width="scene.width"
          :height="scene.height"
          class="pointer-events-none absolute"
        >
          <g
            v-for="edge in wires"
            :key="edge.id"
            :class="edge.active ? 'text-accent' : 'text-ink-soft/45'"
          >
            <path
              :d="edge.path"
              fill="none"
              stroke="currentColor"
              :stroke-width="edge.active ? 2 : 1.35"
            />
            <path :d="`M${edge.a},${edge.b - 4}l6,4l-6,4Z`" fill="currentColor" />
          </g>
        </svg>
        <button
          v-for="node in scene.nodes"
          :key="node.id"
          type="button"
          :title="node.path || node.label"
          :aria-expanded="node.path && node.folder ? opened.has(node.path) || expanded : undefined"
          :aria-pressed="node.folder ? undefined : node.path === selected"
          :disabled="!node.path || (node.folder && expanded)"
          class="absolute flex items-center gap-2 rounded-xl border bg-surface px-3 text-left shadow-sm"
          :class="
            !node.folder && node.path === selected
              ? 'border-accent ring-2 ring-accent/25'
              : 'border-line enabled:hover:border-accent'
          "
          :style="{
            left: node.x + 'px',
            top: node.y + 'px',
            width: nodeWidth + 'px',
            height: nodeHeight + 'px',
          }"
          @click="visit(node)"
        >
          <span class="shrink-0 rounded-lg bg-accent-soft p-2 text-accent">
            <component
              :is="
                !node.path
                  ? GitPullRequest
                  : node.folder
                    ? opened.has(node.path) || expanded
                      ? FolderOpen
                      : FolderClosed
                    : FileCode2
              "
              :size="17"
            />
          </span>
          <span class="min-w-0">
            <strong class="block truncate text-[13px]">{{ node.label }}</strong>
            <span class="block truncate text-xs text-ink-soft">{{
              node.folder ? node.count + " 个变更文件" : status(node.path)
            }}</span>
          </span>
        </button>
      </div>
    </section>
    <DiagramViewportControls :zoom="zoom" @scale="scale" @center="center" @fit="fit" />
  </div>
</template>
