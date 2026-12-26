<script setup lang="ts">
import { useEventListener } from "@vueuse/core";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "reka-ui";
import { inject, type Ref, watchEffect } from "vue";
import { type ContextAction, isContextMenuKey } from "./contextMenu";

const props = defineProps<{ items: readonly ContextAction[]; label: string }>();
const emit = defineEmits<{ closeAutoFocus: [event: Event] }>();
const open = defineModel<boolean>("open", { default: false });
const windowVisible = inject<Readonly<Ref<boolean>> | undefined>("v5WindowVisible", undefined);

function nativeTarget(target: EventTarget | null) {
  return (
    target instanceof Element &&
    !!target.closest(
      "input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], audio[controls], video[controls], [data-native-context-menu]",
    )
  );
}
function keepNative(event: MouseEvent) {
  if (nativeTarget(event.target)) event.stopImmediatePropagation();
}
function openFromKeyboard(event: KeyboardEvent) {
  if (event.defaultPrevented || nativeTarget(event.target) || !isContextMenuKey(event)) return;
  event.preventDefault();
  event.stopPropagation();
  open.value = true;
}
watchEffect((cleanup) => {
  if (!props.items.length || windowVisible?.value === false) {
    if (open.value) open.value = false;
    return;
  }
  if (open.value)
    cleanup(
      useEventListener(window, "blur", () => {
        open.value = false;
      }),
    );
});
</script>

<template>
  <ContextMenuRoot v-if="items.length" v-model:open="open">
    <ContextMenuTrigger
      as-child
      data-app-context-trigger
      aria-haspopup="menu"
      :aria-expanded="open"
      @contextmenu.capture="keepNative"
      @keydown="openFromKeyboard"
    >
      <slot />
    </ContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent
        data-app-context-menu
        :aria-label="label"
        :collision-padding="12"
        class="z-[900] min-w-36 max-w-[min(19rem,calc(100vw-24px))] max-h-[var(--reka-context-menu-content-available-height)] overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg"
        @keydown.esc.stop.prevent="open = false"
        @close-auto-focus="emit('closeAutoFocus', $event)"
      >
        <template v-for="(item, index) in items" :key="item.id">
          <ContextMenuSeparator
            v-if="index > 0 && item.separatorBefore"
            class="my-1 h-px bg-line"
          />
          <ContextMenuItem
            v-bind="item.data"
            :data-context-action="item.id"
            :disabled="item.disabled"
            :text-value="item.label"
            :class="
              item.danger
                ? 'text-ochre data-highlighted:bg-ochre/10'
                : 'data-highlighted:bg-accent-soft data-highlighted:text-accent'
            "
            class="flex min-h-8 cursor-default items-center gap-2 rounded-lg px-2 outline-none data-disabled:opacity-40"
            @select="item.select"
          >
            <component
              :is="item.icon"
              v-if="item.icon"
              :size="14"
              class="shrink-0"
              aria-hidden="true"
            />
            <span class="min-w-0 break-words">{{ item.label }}</span>
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
  <slot v-else />
</template>
