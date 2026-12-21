<script setup lang="ts">
import { Bookmark, FileText, Search, X } from "@lucide/vue";
import AppButton from "@/components/base/AppButton.vue";
import type { PromptFilter, usePromptManager } from "@/composables/usePromptManager";

defineProps<{
  groupedRows: ReturnType<typeof usePromptManager>["groupedRows"]["value"];
  count: number;
  selected: string;
  dirty: boolean;
  promptBusy: boolean;
}>();
defineEmits<{ choose: [id: string] }>();
const search = defineModel<string>("search", { required: true });
const filter = defineModel<PromptFilter>("filter", { required: true });
const showList = defineModel<boolean>("showList", { required: true });
const filters = [
  { id: "all", label: "全部" },
  { id: "builtin", label: "内置" },
  { id: "personal", label: "个人" },
] as const;
</script>
<template>
  <aside
    data-prompt-list
    class="min-h-0 min-w-0 flex-1 flex-col border-line bg-paper/35 @min-[485px]/prompts:flex @min-[485px]/prompts:w-[35%] @min-[485px]/prompts:max-w-62 @min-[485px]/prompts:flex-none @min-[485px]/prompts:border-r"
    :class="showList ? 'flex' : 'hidden'"
  >
    <div class="space-y-2 border-b border-line p-2.5">
      <AppButton
        size="sm"
        variant="ghost"
        class="@min-[485px]/prompts:hidden"
        @click="showList = false"
        >返回当前模板</AppButton
      >
      <label
        class="flex h-9 min-w-0 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 focus-within:border-accent"
      >
        <Search :size="15" class="shrink-0 text-ink-soft" />
        <input
          v-model="search"
          class="min-w-0 flex-1 bg-transparent text-xs outline-none"
          placeholder="搜索提示词"
          aria-label="搜索提示词"
        >
        <button
          v-if="search"
          type="button"
          aria-label="清除搜索"
          class="text-ink-soft hover:text-ink"
          @click="search = ''"
        >
          <X :size="14" />
        </button>
      </label>
      <fieldset class="flex gap-0.5 rounded-md bg-paper-deep/60 p-0.5" aria-label="模板来源">
        <button
          v-for="item in filters"
          :key="item.id"
          type="button"
          :aria-pressed="filter === item.id"
          class="min-h-7 flex-1 rounded px-1 text-[11px] font-medium"
          :class="
            filter === item.id ? 'bg-surface text-ink shadow-xs' : 'text-ink-soft hover:text-ink'
          "
          @click="filter = item.id"
        >
          {{ item.label }}
        </button>
      </fieldset>
    </div>
    <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-1.5 py-1">
      <div v-for="group in groupedRows" :key="group.key" class="pb-2">
        <h3
          class="flex items-center justify-between gap-1 px-2 pt-2 pb-1 text-[11px] font-semibold text-ink-soft"
        >
          <span class="truncate" :title="group.label">{{ group.label }}</span
          ><span>{{ group.items.length }}</span>
        </h3>
        <button
          v-for="item in group.items"
          :key="item.id"
          type="button"
          :disabled="promptBusy || (dirty && selected !== item.id)"
          :aria-current="selected === item.id ? 'true' : undefined"
          class="flex min-h-9 w-full min-w-0 items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-paper-deep/50 disabled:opacity-45"
          :class="
            selected === item.id
              ? 'bg-accent-soft font-semibold text-accent hover:bg-accent-soft'
              : 'text-ink'
          "
          @click="$emit('choose', item.id)"
        >
          <component
            :is="item.built ? FileText : Bookmark"
            :size="13"
            class="shrink-0 opacity-75"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate" :title="item.title">{{ item.title }}</span>
          <span
            v-if="item.modified"
            class="size-1.5 shrink-0 rounded-full bg-accent"
            title="已自定义"
            role="img"
            aria-label="已自定义"
          />
        </button>
      </div>
      <p v-if="!count" class="px-3 py-6 text-center text-xs text-ink-soft">
        {{ filter === "personal" && !search ? "暂无个人模板，点击新增开始。" : "没有匹配的模板。" }}
      </p>
    </div>
    <footer class="shrink-0 border-t border-line px-3 py-2 text-[11px] text-ink-soft">
      {{ count }} 个模板<span v-if="dirty"> · 当前有未保存修改</span>
    </footer>
  </aside>
</template>
