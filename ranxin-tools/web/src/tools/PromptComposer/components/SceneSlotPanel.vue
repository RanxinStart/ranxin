<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import { computed } from "vue";
import ValueContentDialog from "@/popup/prompt-composer/ValueContentDialog.vue";
import type { SceneActions, SceneCategoryDef, SceneSlots, SceneValueDef } from "../types";

const props = defineProps<{
  category: SceneCategoryDef;
  slots: SceneSlots;
  actions: SceneActions;
}>();

const selected = computed<SceneValueDef | null>(() => {
  const id = props.slots[props.category.id];
  return props.category.values.find((item) => item.id === id) ?? null;
});

function contentOf(value: SceneValueDef): string {
  return (value.desc ?? "").trim() || value.name;
}

async function viewContent(value: SceneValueDef): Promise<void> {
  await useFunctionComponent({
    component: ValueContentDialog,
    props: { name: value.name, content: contentOf(value), readonly: true },
  });
}
</script>

<template>
  <div class="flex h-full flex-col">
    <p class="mb-2 text-[11px] text-ink-mute">
      拖到界面任意预览位置即可应用；同类新值自动替换旧值。
    </p>

    <!-- biome-ignore lint/a11y/noStaticElementInteractions: 原生 HTML5 拖拽源 -->
    <div
      v-if="selected"
      class="flex min-h-0 flex-1 flex-col rounded-button border border-gold-line/70 bg-gold/[0.06] p-2"
      draggable="true"
      @dragstart="actions.startSlotDrag($event, { categoryId: category.id })"
    >
      <div class="mb-2 flex cursor-grab items-center gap-2 active:cursor-grabbing">
        <span class="min-w-0 flex-1 truncate text-sm font-semibold text-gold">
          {{ selected.name }}
        </span>
        <span class="font-mono text-[10px] text-ink-mute">{{ contentOf(selected).length }} 字</span>
        <button
          type="button"
          class="text-[10px] text-ink-dim hover:text-gold"
          @click.stop="viewContent(selected)"
          @dragstart.prevent
        >
          查看
        </button>
        <button
          type="button"
          class="text-xs text-ink-mute hover:text-sakura-deep"
          title="清除"
          @click.stop="actions.clearSlot(category.id)"
          @dragstart.prevent
        >
          ×
        </button>
      </div>
      <div
        class="min-h-24 flex-1 overflow-y-auto whitespace-pre-wrap break-words rounded-button border border-gold-line/40 bg-paper p-3 text-xs leading-relaxed text-ink"
      >
        {{ contentOf(selected) }}
      </div>
    </div>

    <div
      v-else
      class="flex min-h-24 flex-1 items-center justify-center rounded-button border border-dashed border-gold-line/70 bg-paper/60 p-3 text-center text-xs text-ink-mute"
    >
      拖入「{{ category.name }}」分类的值，或拖到预览区任意位置
    </div>
  </div>
</template>
