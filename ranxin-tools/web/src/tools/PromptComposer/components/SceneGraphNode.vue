<script setup lang="ts">
import { WandSparkles, X } from "@lucide/vue";
import type { GraphNodeView } from "../types";
import { GRAPH_NODE_HEIGHT, GRAPH_NODE_WIDTH, GRAPH_PORT_OFFSET_Y } from "../types";

const props = defineProps<{ node: GraphNodeView; connecting: boolean; highlight: boolean }>();
const emit = defineEmits<{
  (e: "dragStart", event: PointerEvent): void;
  (e: "outputDown", event: PointerEvent): void;
  (e: "inputUp", event: PointerEvent): void;
  (e: "inputClick"): void;
  (e: "clear"): void;
  (e: "contextMenu", event: MouseEvent): void;
}>();

const isEffect = () => props.node.kind === "effect";
const nodeHeight = () => (isEffect() ? 160 : GRAPH_NODE_HEIGHT);
</script>

<template>
  <article
    data-graph-node
    class="absolute cursor-grab rounded-2xl active:cursor-grabbing"
    :style="{
      left: `${node.pos.x}px`,
      top: `${node.pos.y}px`,
      width: `${GRAPH_NODE_WIDTH}px`,
      height: `${nodeHeight()}px`,
    }"
    :title="node.kind === 'effect' ? node.effectDescription : node.content"
    @pointerdown="emit('dragStart', $event)"
    @click.stop="emit('inputClick')"
    @keydown.enter="emit('inputClick')"
    @contextmenu.prevent="emit('contextMenu', $event)"
  >
    <div
      class="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white shadow-lg ring-1 ring-slate-900/10"
      :class="highlight ? 'ring-2 ring-emerald-400' : ''"
    >
      <!-- 效果器节点 -->
      <template v-if="node.kind === 'effect'">
        <header
          class="flex shrink-0 items-center gap-2 border-b px-4 py-2.5"
          :style="{ background: `${node.color}14`, borderColor: `${node.color}33` }"
        >
          <span
            class="grid h-7 w-7 place-items-center rounded-lg text-white"
            :style="{ background: node.color }"
          >
            <WandSparkles :size="15" />
          </span>
          <span
            class="truncate text-xs font-semibold uppercase tracking-wide"
            :style="{ color: node.color }"
          >
            效果器
          </span>
          <button
            type="button"
            :aria-label="`移除${node.effectName}`"
            class="-mr-1 ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-300 hover:text-rose-500"
            @pointerdown.stop
            @click.stop="emit('clear')"
          >
            <X :size="14" />
          </button>
        </header>
        <div class="flex min-h-0 flex-1 flex-col justify-center px-4">
          <p class="truncate text-base font-semibold text-slate-800">{{ node.effectName }}</p>
          <p class="mt-1.5 text-xs leading-5 text-slate-500">{{ node.effectDescription }}</p>
          <p class="mt-2 text-[11px] text-slate-400">
            {{
              node.effectKind === "dedupe-lines"
                ? "对上游文本生效，再传给下游"
                : node.effectKind === "no-wrap" ||
                    node.effectKind === "merge-spaces" ||
                    node.effectKind === "yaml-array-to-json" ||
                    node.effectKind === "remove-spaces"
                  ? "作用于每个分类的值，位置不限"
                  : "当前版本不支持该效果器"
            }}
          </p>
        </div>
      </template>

      <!-- 值节点 -->
      <template v-else>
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
      </template>
    </div>

    <button
      type="button"
      data-port="in"
      :aria-label="`${node.kind === 'effect' ? node.effectName : node.valueName} 输入端口`"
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
      :aria-label="`${node.kind === 'effect' ? node.effectName : node.valueName} 输出端口`"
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
