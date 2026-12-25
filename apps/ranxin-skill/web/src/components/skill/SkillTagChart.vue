<script setup lang="ts">
import { computed } from "vue";
import { summarizeTags } from "@/lib/skillAnalytics";
import {
  buildCooccurrenceLinks,
  buildTagConstellation,
  type ConstellationNode,
  skillAccentColor,
} from "@/lib/skillVisual";
import type { ReleaseDto, TagDto } from "@/types/skill";

const props = defineProps<{
  releases: ReleaseDto[];
  options: TagDto[];
  selectedTags: string[];
}>();
const emit = defineEmits<{ toggleTag: [id: string] }>();

const summary = computed(() => summarizeTags(props.releases, props.options));
const nodes = computed(() => buildTagConstellation(summary.value.slices, 9));
const nodeMap = computed(() => new Map(nodes.value.map((node) => [node.id, node])));
const links = computed(() =>
  buildCooccurrenceLinks(props.releases, summary.value.slices, 10).filter(
    (link) => nodeMap.value.has(link.source) && nodeMap.value.has(link.target),
  ),
);
const maxLinkCount = computed(() => Math.max(1, ...links.value.map((link) => link.count)));
const topBars = computed(() => summary.value.slices.slice(0, 3));
const maxTagCount = computed(() => Math.max(1, ...topBars.value.map((slice) => slice.count)));
const hasFilter = computed(() => props.selectedTags.length > 0);

function linkHighlighted(source: string, target: string): boolean {
  if (!hasFilter.value) return false;
  return props.selectedTags.includes(source) || props.selectedTags.includes(target);
}

function nodeSizeStyle(node: ConstellationNode, selected: boolean) {
  const color = skillAccentColor([node.id]);
  // 双向容器单位取小值：无论星图容器宽高比如何变化，节点都不会重叠。
  const size = `min(${((node.r * 2) / 420) * 100}cqw, ${((node.r * 2) / 246) * 100}cqh)`;
  return {
    width: size,
    height: size,
    boxShadow: selected
      ? undefined
      : `0 0 0 3px color-mix(in srgb, ${color} 15%, transparent), 0 8px 18px -8px color-mix(in srgb, ${color} 45%, transparent)`,
  };
}

function nodeTintStyle(id: string) {
  const color = skillAccentColor([id]);
  return {
    background: `radial-gradient(circle at 32% 28%, ${color}38, ${color}0f 72%)`,
  };
}
</script>

<template>
  <section class="min-w-0" aria-label="标签覆盖与分布">
    <div v-if="releases.length && nodes.length" class="tag-chart-body">
      <div class="tag-chart-map relative h-[168px] select-none [container-type:size]">
        <svg
          viewBox="0 0 420 246"
          preserveAspectRatio="none"
          class="pointer-events-none absolute inset-0 size-full overflow-visible"
          role="img"
          aria-label="标签共现关系连线图"
        >
          <title>标签共现关系图：连线代表两个标签被同一批技能同时使用</title>
          <g fill="none" stroke-width="1">
            <ellipse
              cx="210"
              cy="123"
              rx="58"
              ry="42"
              stroke-dasharray="3 5"
              vector-effect="non-scaling-stroke"
              class="stroke-accent/20"
            />
            <ellipse
              cx="210"
              cy="123"
              rx="122"
              ry="82"
              stroke-dasharray="3 6"
              vector-effect="non-scaling-stroke"
              class="stroke-accent/15"
            />
            <ellipse
              cx="210"
              cy="123"
              rx="182"
              ry="118"
              stroke-dasharray="2 7"
              vector-effect="non-scaling-stroke"
              class="stroke-accent/10"
            />
          </g>
          <g>
            <line
              v-for="link in links"
              :key="`${link.source}-${link.target}`"
              :x1="nodeMap.get(link.source)?.x"
              :y1="nodeMap.get(link.source)?.y"
              :x2="nodeMap.get(link.target)?.x"
              :y2="nodeMap.get(link.target)?.y"
              :stroke="linkHighlighted(link.source, link.target) ? '#4f46e5' : '#6366f1'"
              :stroke-opacity="
                linkHighlighted(link.source, link.target)
                  ? 0.85
                  : 0.12 + (link.count / maxLinkCount) * 0.32
              "
              :stroke-width="
                linkHighlighted(link.source, link.target)
                  ? 2.2
                  : 0.8 + (link.count / maxLinkCount) * 1.8
              "
              stroke-linecap="round"
              vector-effect="non-scaling-stroke"
            >
              <title>
                {{ nodeMap.get(link.source)?.label }} × {{ nodeMap.get(link.target)?.label }}：{{
                  link.count
                }}
                个技能共同标注
              </title>
            </line>
          </g>
        </svg>

        <button
          v-for="node in nodes"
          :key="node.id"
          type="button"
          class="group absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center focus-visible:z-20"
          :style="{ left: `${(node.x / 420) * 100}%`, top: `${(node.y / 246) * 100}%` }"
          :aria-pressed="selectedTags.includes(node.id)"
          :title="`筛选标签：${node.label}（${node.count} 个技能）`"
          @click="emit('toggleTag', node.id)"
        >
          <span
            class="relative flex flex-col items-center justify-center overflow-hidden rounded-full transition-transform duration-150 group-hover:scale-105"
            :class="
              selectedTags.includes(node.id)
                ? 'bg-gradient-to-br from-indigo-500 via-indigo-600 to-cyan-500 text-white shadow-[0_10px_24px_-6px_rgb(79_70_229/65%)] ring-4 ring-accent/20'
                : 'bg-surface text-ink ring-1 ring-accent/15'
            "
            :style="nodeSizeStyle(node, selectedTags.includes(node.id))"
          >
            <span
              v-if="!selectedTags.includes(node.id)"
              class="pointer-events-none absolute inset-0 rounded-full"
              :style="nodeTintStyle(node.id)"
              aria-hidden="true"
            />
            <span
              class="relative font-mono text-xs leading-3.5 font-bold tabular-nums"
              :class="selectedTags.includes(node.id) ? 'text-white' : 'text-ink'"
            >
              {{ node.count }}
            </span>
            <span
              class="relative mt-0.5 max-w-[92%] truncate text-[10px] leading-3 font-medium"
              :class="selectedTags.includes(node.id) ? 'text-indigo-50' : 'text-muted'"
            >
              {{ node.label }}
            </span>
          </span>
        </button>
      </div>

      <section v-if="topBars.length" class="tag-chart-rank" aria-label="主要标签排行">
        <button
          v-for="(slice, index) in topBars"
          :key="slice.id"
          type="button"
          class="group min-w-0 rounded-lg border border-line/80 bg-surface-2/60 px-2 py-1.5 text-left transition-colors hover:border-accent/30 hover:bg-accent-soft/40"
          :class="selectedTags.includes(slice.id) ? 'border-accent/40 bg-accent-soft/60' : ''"
          :aria-pressed="selectedTags.includes(slice.id)"
          :title="`筛选标签：${slice.label}（${slice.count} 个技能，覆盖 ${Math.round(slice.ratio * 100)}%）`"
          @click="emit('toggleTag', slice.id)"
        >
          <span class="flex items-center justify-between gap-1 text-[10px] leading-3.5 text-muted">
            <span class="font-mono">0{{ index + 1 }}</span>
            <span class="font-mono tabular-nums">{{ slice.count }} 个</span>
          </span>
          <span
            class="mt-0.5 block truncate text-[11px] leading-4 font-medium"
            :class="selectedTags.includes(slice.id) ? 'text-accent' : 'text-ink'"
          >
            {{ slice.label }}
          </span>
          <span class="mt-1 block h-1 overflow-hidden rounded-full bg-soft" aria-hidden="true">
            <span
              class="block h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500"
              :style="{ width: `${Math.max((slice.count / maxTagCount) * 100, 4)}%` }"
            />
          </span>
        </button>
      </section>
    </div>

    <p
      v-else
      class="mt-2 rounded-xl border border-dashed border-line bg-surface-2 px-4 py-8 text-center text-xs text-muted"
    >
      当前空间暂无可统计的已发布技能
    </p>
  </section>
</template>
