<script setup lang="ts">
import { X } from "@lucide/vue";
import type { GraphNodeView } from "../types";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH, GRAPH_PORT_OFFSET_Y } from "../types";

defineProps<{ node: GraphNodeView; connecting: boolean; highlight: boolean }>();
const emit = defineEmits<{
  (e: "dragStart", event: PointerEvent): void;
  (e: "outputDown", event: PointerEvent): void;
  (e: "inputUp", event: PointerEvent): void;
  (e: "inputClick"): void;
  (e: "clear"): void;
  (e: "contextMenu", event: MouseEvent): void;
}>();
</script>

<template>
  <article
    data-graph-node
    class="absolute cursor-grab rounded-2xl active:cursor-grabbing"
    :style="{
      left: `${node.pos.x}px`,
      top: `${node.pos.y}px`,
      width: `${GRAPH_NODE_WIDTH}px`,
      height: `${GRAPH_NODE_HEIGHT}px`,
    }"
    :title="node.content"
    @pointerdown="emit('dragStart', $event)"
    @click.stop="emit('inputClick')"
    @keydown.enter="emit('inputClick')"
    @contextmenu.prevent="emit('contextMenu', $event)"
  >
    <div
      class="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-900/10"
      :class="highlight ? 'ring-2 ring-emerald-400' : ''"
    >
      <header class="flex shrink-0 items-center gap-2 border-b border-slate-100 px-4 py-2.5">
        <span class="truncate text-xs font-semibold uppercase tracking-wide text-indigo-500">
          {{ node.categoryName }}
        </span>
        <button
          type="button"
          :aria-label="`清除${node.categoryName}`"
          class="-mr-1 ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-300 hover:text-rose-500"
          @pointerdown.stop
          @click.stop="emit('clear')"
        >
          <X :size="14" />
        </button>
      </header>
      <p class="shrink-0 truncate px-4 pt-3 text-base font-semibold text-slate-800">
        {{ node.valueName }}
      </p>
      <p
        v-if="node.content"
        class="no-scrollbar mt-1.5 min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-all px-4 pb-3 text-sm leading-6 text-slate-500"
      >
        {{ node.content }}
      </p>
      <div
        v-else
        class="mt-1.5 flex min-h-0 flex-1 items-start justify-start rounded-xl bg-slate-50/70 px-4 pt-3 text-xs text-slate-300"
      >
        未添加内容
      </div>
    </div>

    <button
      type="button"
      data-port="in"
      :aria-label="`${node.valueName} 输入端口`"
      class="absolute -left-4 z-10 grid h-9 w-9 place-items-center"
      :style="{ top: `${GRAPH_PORT_OFFSET_Y - 18}px` }"
      @pointerdown.stop
      @pointerup.stop="emit('inputUp', $event)"
      @click.stop="emit('inputClick')"
    >
      <span
        class="h-4 w-4 rounded-full border-2 border-white bg-slate-400 shadow transition"
        :class="connecting ? 'scale-125 bg-indigo-500' : ''"
      />
    </button>
    <button
      type="button"
      data-port="out"
      :aria-label="`${node.valueName} 输出端口`"
      class="group absolute -right-4 z-10 grid h-9 w-9 place-items-center"
      :style="{ top: `${GRAPH_PORT_OFFSET_Y - 18}px` }"
      @pointerdown.stop="emit('outputDown', $event)"
    >
      <span
        class="h-4 w-4 rounded-full border-2 border-white bg-indigo-500 shadow transition group-hover:scale-125"
      />
    </button>
  </article>
</template>
