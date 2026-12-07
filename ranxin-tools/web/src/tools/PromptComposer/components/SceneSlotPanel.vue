<script setup lang="ts">
import { useFunctionComponent } from "@stardev/fn-component-gen";
import ValueContentDialog from "@/popup/prompt-composer/ValueContentDialog.vue";
import type { SceneActions, SceneCategoryDef, SceneSlots, SceneValueDef } from "../types";

const props = defineProps<{
  categories: SceneCategoryDef[];
  slots: SceneSlots;
  actions: SceneActions;
  activeCategoryId: string | null;
}>();

const emit = defineEmits<(e: "select", categoryId: string) => void>();

function selected(category: SceneCategoryDef): SceneValueDef | null {
  const id = props.slots[category.id];
  return category.values.find((item) => item.id === id) ?? null;
}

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
  <div class="space-y-2">
    <p class="text-[11px] text-ink-mute">
      点分类名切换到左侧编辑；拖入的值自动进入对应分区，同类新值替换旧值。
    </p>
    <div
      v-for="category in categories"
      :key="category.id"
      class="rounded-button border border-gold-line/50 bg-paper-soft/50 p-3"
    >
      <button
        type="button"
        class="mb-2 flex w-full items-center gap-2 text-left"
        @click="emit('select', category.id)"
      >
        <span
          class="text-xs font-semibold"
          :class="activeCategoryId === category.id ? 'text-gold' : 'text-ink'"
        >
          {{ category.name }}
        </span>
        <span class="font-mono text-[10px] text-ink-mute">
          {{ category.values.length }}
          个可选值
        </span>
        <span v-if="activeCategoryId === category.id" class="ml-auto text-[10px] text-gold">
          ← 左侧正在编辑
        </span>
      </button>

      <!-- biome-ignore lint/a11y/noStaticElementInteractions: 原生 HTML5 拖拽源 -->
      <div
        v-if="selected(category)"
        class="rounded-button border border-gold-line/70 bg-gold/[0.06] p-2"
        draggable="true"
        @dragstart="actions.startSlotDrag($event, { categoryId: category.id })"
      >
        <div class="mb-1.5 flex cursor-grab items-center gap-2 active:cursor-grabbing">
          <span class="min-w-0 flex-1 truncate text-xs font-semibold text-gold">
            {{ selected(category)?.name }}
          </span>
          <span class="font-mono text-[10px] text-ink-mute">
            {{ contentOf(selected(category) as SceneValueDef).length }}
            字
          </span>
          <button
            type="button"
            class="text-[10px] text-ink-dim hover:text-gold"
            @click.stop="viewContent(selected(category) as SceneValueDef)"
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
          class="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-button border border-gold-line/40 bg-paper p-2 text-xs leading-relaxed text-ink"
        >
          {{ contentOf(selected(category) as SceneValueDef) }}
        </div>
      </div>
      <div
        v-else
        class="rounded-button border border-dashed border-gold-line/70 bg-paper/60 px-3 py-3 text-center text-xs text-ink-mute"
      >
        拖入「{{ category.name }}」分类的值，或拖到本应用任意位置
      </div>
    </div>
    <p v-if="categories.length === 0" class="text-xs text-ink-mute">
      先在左侧新建分类，这里会出现对应分区。
    </p>
  </div>
</template>
