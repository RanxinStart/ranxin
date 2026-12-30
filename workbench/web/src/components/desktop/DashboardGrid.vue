<script setup lang="ts">
import { useElementSize } from "@vueuse/core";
import { computed, useTemplateRef } from "vue";
import {
  type DashboardCard,
  type DashboardRowSize,
  dashboardGap,
  layoutDashboard,
  layoutDashboardRows,
} from "./dashboardGrid";

const props = defineProps<{
  cards: readonly DashboardCard[];
  minColumnWidth?: number;
  maxColumnWidth?: number;
  gap?: number;
  squareRows?: DashboardRowSize;
}>();
const board = useTemplateRef<HTMLElement>("board");
const { width, height } = useElementSize(board);
const layout = computed(() => layoutDashboard(props.cards, width.value, props));
const rows = computed(() =>
  layoutDashboardRows(layout.value.columnWidth, height.value, props.gap, props.squareRows),
);
</script>

<template>
  <div
    ref="board"
    class="grid min-w-0 justify-start content-start"
    :class="{ 'min-h-0': squareRows }"
    :data-dashboard-columns="layout.columns"
    :data-dashboard-row-capacity="squareRows && layout.columns > 1 ? rows.capacity : undefined"
    data-dashboard-grid
    :style="{
      gap: `${gap ?? dashboardGap}px`,
      gridTemplateColumns:
        layout.columns === 1
          ? 'minmax(0, 1fr)'
          : `repeat(${layout.columns}, minmax(0, ${layout.columnWidth}px))`,
      gridAutoRows:
        layout.columns === 1
          ? 'auto'
          : squareRows
            ? `${rows.rowHeight}px`
            : 'minmax(11.5rem, auto)',
    }"
  >
    <div
      v-for="card in layout.cards"
      :key="card.key"
      class="grid min-w-0"
      :class="{ 'min-h-0': squareRows && layout.columns > 1 }"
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
