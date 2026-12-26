<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { useElementSize, usePreferredReducedMotion } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import AppFolderItemMenu from "./AppFolderItemMenu.vue";
import AppIcon from "./AppIcon.vue";
import type { DesktopApp } from "./desktopApps";

// 只按调用方给出的顺序分页，条目身份和启动目标均使用 App 路径。
type FolderItem = DesktopApp & {
  hint?: string;
  data?: Record<`data-${string}`, string>;
  actionLabel?: string;
};
const props = defineProps<{
  items: readonly FolderItem[];
  label: string;
  actionDisabled?: boolean;
  buttonItems?: boolean;
}>();
const emit = defineEmits<{ selectAction: [path: string]; launch: [path: string] }>();
const folder = ref<HTMLElement>();
const strip = ref<HTMLElement>();
const { width } = useElementSize(strip);
const { height } = useElementSize(folder);
const columns = computed(() => Math.max(1, Math.floor((width.value + 8) / 106)));
// 留出页码提示，并为最大图标高度、标题和行间距预留空间。
const rows = computed(() => Math.max(1, Math.min(3, Math.floor((height.value - 40 + 8) / 114))));
const capacity = computed(() => columns.value * rows.value);
const pages = computed(() =>
  Array.from({ length: Math.ceil(props.items.length / capacity.value) }, (_, i) =>
    props.items.slice(i * capacity.value, (i + 1) * capacity.value),
  ),
);
const page = ref(0);
const motion = usePreferredReducedMotion();
function move(index: number) {
  const el = strip.value;
  if (!el || index < 0 || index >= pages.value.length) return;
  el.scrollTo({
    left: index * el.clientWidth,
    behavior: motion.value === "reduce" ? "auto" : "smooth",
  });
}
function syncPage() {
  const el = strip.value;
  if (el?.clientWidth) page.value = Math.round(el.scrollLeft / el.clientWidth);
}
watch([() => props.items, capacity], () => {
  page.value = 0;
  if (strip.value) strip.value.scrollLeft = 0;
});
function iconEntries() {
  return Array.from(strip.value?.querySelectorAll<HTMLElement>("[data-app-folder-item]") ?? []);
}
function focusEntry(edge: "first" | "last") {
  const icons = iconEntries();
  icons.at(edge === "first" ? 0 : -1)?.focus();
}
defineExpose({ focusEntry });
function keys(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return;
  const step: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowDown: columns.value,
    ArrowUp: -columns.value,
    PageUp: -capacity.value,
    PageDown: capacity.value,
  };
  const offset = step[event.key];
  if (offset === undefined || !(event.target instanceof HTMLElement)) return;
  const icons = iconEntries();
  const current = icons.indexOf(event.target);
  if (current < 0) return;
  event.preventDefault();
  icons[Math.min(Math.max(current + offset, 0), icons.length - 1)]?.focus();
}
</script>

<template>
  <nav
    ref="folder"
    v-if="items.length"
    :aria-label="label"
    data-app-folder-grid
    class="flex min-h-32 flex-1 flex-col"
  >
    <div
      ref="strip"
      class="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
      @scroll="syncPage"
    >
      <div
        v-for="(entries, index) in pages"
        :key="index"
        class="grid w-full shrink-0 snap-center content-start gap-2"
        :style="{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))` }"
      >
        <AppFolderItemMenu
          v-for="app in entries"
          :key="app.path"
          :action-label="app.actionLabel"
          :disabled="actionDisabled"
          @select="$emit('selectAction', app.path)"
        >
          <component
            :is="buttonItems ? 'button' : RouterLink"
            v-bind="{ ...(buttonItems ? { type: 'button' } : { to: app.path }), ...app.data }"
            @click="buttonItems && emit('launch', app.path)"
            @keydown="keys"
            :data-app-folder-item="app.path"
            :title="app.label"
            :aria-label="`打开 ${app.label}`"
            :aria-description="app.hint"
            class="group flex w-full min-w-0 flex-col items-center gap-2 rounded-2xl px-1 py-1 hover:bg-surface/55 focus-visible:bg-surface/55 focus-visible:-outline-offset-2"
          >
            <AppIcon
              :app="app"
              :data-desktop-app="app.path"
              class="[--rx-app-icon-size:clamp(45px,13vw,58px)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-90"
            />
            <span
              class="line-clamp-2 h-8 max-w-full text-center text-xs leading-4 font-medium wrap-anywhere"
              >{{
                app.label
              }}</span
            >
          </component>
        </AppFolderItemMenu>
      </div>
    </div>
    <div v-if="pages.length > 1" class="mt-2 flex shrink-0 items-center justify-center gap-1">
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft enabled:hover:bg-surface/55 disabled:opacity-30"
        aria-label="上一页"
        :disabled="page === 0"
        @click="move(page - 1)"
      >
        <ChevronLeft :size="16" />
      </button>
      <div class="flex min-w-0 overflow-x-auto rounded-full bg-ink/8 px-1 [scrollbar-width:none]">
        <button
          v-for="n in pages.length"
          :key="n"
          type="button"
          :aria-current="page === n - 1 ? 'page' : undefined"
          :aria-label="`第 ${n} 页`"
          class="group grid h-6 w-5 shrink-0 place-items-center rounded-full focus-visible:-outline-offset-2"
          @click="move(n - 1)"
        >
          <span
            class="size-1.5 rounded-full bg-ink/30 group-hover:bg-ink/60 group-aria-[current=page]:bg-ink"
          />
        </button>
      </div>
      <button
        type="button"
        class="grid size-8 shrink-0 place-items-center rounded-full text-ink-soft enabled:hover:bg-surface/55 disabled:opacity-30"
        aria-label="下一页"
        :disabled="page >= pages.length - 1"
        @click="move(page + 1)"
      >
        <ChevronRight :size="16" />
      </button>
    </div>
  </nav>
</template>
