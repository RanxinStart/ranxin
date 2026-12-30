<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, useTemplateRef } from "vue";
import { type DashboardCard, dashboardGap, layoutDashboard } from "./dashboardGrid";

const props = defineProps<{
  cards: readonly DashboardCard[];
  minColumnWidth?: number;
  maxColumns?: number;
  gap?: number;
  fill?: boolean;
}>();
const board = useTemplateRef<HTMLElement>("board");
const { width } = useElementSize(board);
const layout = computed(() => layoutDashboard(props.cards, width.value, props));
</script>

<template>
  <div
    ref="board"
    class="grid min-w-0 justify-start"
    :data-dashboard-columns="layout.columns"
    data-dashboard-grid
    :style="{
      gap: `${gap ?? dashboardGap}px`,
      gridTemplateColumns:
        layout.columns === 1
          ? 'minmax(0, 1fr)'
          : `repeat(${layout.columns}, minmax(0, ${fill ? '1fr' : `${layout.columnWidth}px`}))`,
      gridAutoRows:
        layout.columns === 1 ? 'auto' : fill ? 'minmax(5rem, 1fr)' : 'minmax(11.5rem, auto)',
    }"
  >
    <div
      v-for="card in layout.cards"
      :key="card.key"
      class="grid min-w-0"
      :class="{ 'min-h-0': fill }"
      :data-dashboard-card="card.key"
      :style="{
        gridColumn: `${card.column} / span ${card.width}`,
        gridRow: `${card.row} / span ${card.height}`,
      }"
    >
      <slot :name="card.key" />
    </div>
  </div>
</template>
