<script setup lang="ts">
import { computed } from "vue";
import type { History } from "@/apiWorkspace";

const props = defineProps<{ data: History; project: string }>();
const emit = defineEmits<{ pick: [id: string, target: "base" | "head"] }>();
type Tip = { id: string; label: string; parents: string[] };
const tips = computed(() => {
  const rows = (props.data as History & { tips?: Tip[] }).tips ?? [];
  const lanes: string[] = [];
  const nodes = rows.map((row, index) => {
    let lane = lanes.indexOf(row.id);
    if (lane < 0) lane = lanes.length;
    lanes.splice(lane, 1);
    lanes.splice(lane, 0, ...row.parents.filter((p) => !lanes.includes(p)));
    return { ...row, x: 9 + lane * 12, y: index * 36 + 18 };
  });
  const links = nodes.flatMap((node) =>
    node.parents.flatMap((p) => {
      const parent = nodes.find((n) => n.id === p);
      if (!parent) return [];
      const middle = (node.y + parent.y) / 2;
      return [
        {
          key: node.id + p,
          d: `M${node.x},${node.y} C${node.x},${middle} ${parent.x},${middle} ${parent.x},${parent.y}`,
        },
      ];
    }),
  );
  return { nodes, links, width: Math.max(20, ...nodes.map((n) => n.x + 10)) };
});
</script>
<template>
  <aside
    aria-label="分支与历史"
    class="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain bg-surface p-4 text-[13px]"
  >
    <details class="mb-4" open>
      <summary class="cursor-pointer font-semibold">分支关系</summary>
      <div v-if="tips.nodes.length" class="my-2 flex max-h-64 gap-2 overflow-auto">
        <svg
          :width="tips.width"
          :height="tips.nodes.length * 36"
          class="shrink-0 text-accent"
          aria-hidden="true"
        >
          <path
            v-for="link in tips.links"
            :key="link.key"
            :d="link.d"
            stroke="currentColor"
            stroke-width="1.5"
            fill="none"
          />
          <circle
            v-for="n in tips.nodes"
            :key="n.id"
            :cx="n.x"
            :cy="n.y"
            r="4"
            fill="currentColor"
          />
        </svg>
        <div class="min-w-0 flex-1">
          <button
            v-for="n in tips.nodes"
            :key="n.id"
            type="button"
            class="block h-9 w-full truncate text-left text-xs hover:text-accent"
            :title="n.label + ' · 点击设为起点'"
            @click="emit('pick', n.id, 'base')"
          >
            {{ n.label || "共同祖先 / 根提交" }}
            <span class="block font-mono text-ink-soft">{{ n.id.slice(0, 7) }}</span>
          </button>
        </div>
      </div>
      <pre v-else class="overflow-auto py-3 text-xs">{{ data.graph }}</pre>
      <p class="text-xs text-ink-soft">全仓分支 · 省略中间提交 · 点击设为起点</p>
    </details>
    <h2 class="font-semibold">提交历史 · {{ data.commits.length }}</h2>
    <p class="text-xs text-ink-soft">{{ project || "全仓" }} · 最近 60 条</p>
    <div v-for="c in data.commits" :key="c.id" class="mt-4 border-l border-line pl-3">
      <small class="font-mono text-ink-soft">{{ c.date }} · {{ c.id.slice(0, 7) }}</small>
      <p class="my-1 break-all text-xs">{{ c.title }}</p>
      <button type="button" class="mr-3 text-xs text-accent" @click="emit('pick', c.id, 'base')">
        设为起点
      </button><button
        type="button"
        class="text-xs text-accent"
        @click="emit('pick', c.id, 'head')"
      >
        设为终点
      </button>
    </div>
  </aside>
</template>
