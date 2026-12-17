<script setup lang="ts">
import { Check } from "@lucide/vue";
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuRoot,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "reka-ui";
import { dockPrimaryAction } from "@/lib/windowCommands";
import AppIcon from "./AppIcon.vue";
import { type DesktopApp, type DesktopTab, studioProjectId } from "./desktopApps";

const props = defineProps<{
  app: DesktopApp;
  windows: DesktopTab[];
  target?: DesktopTab;
  pinned: boolean;
  open: boolean;
  windowTitle: (path: string) => string;
}>();
const emit = defineEmits<{
  menu: [open: boolean];
  activate: [id: string];
  press: [id: string];
  pin: [];
  tip: [event: Event, label: string];
  hideTip: [];
}>();

function actionLabel() {
  const { app, target } = props;
  if (!target) return app.label;
  if (dockPrimaryAction(target) === "minimize") return `最小化${app.label}`;
  return `${target.minimized ? "恢复" : "切换到"}${app.label}`;
}
function selectApp(event: MouseEvent) {
  if (event.ctrlKey) emit("menu", true);
  else {
    emit("hideTip");
    if (props.target) emit("press", props.target.id);
  }
}
function windowLabel(win: DesktopTab) {
  return [
    props.windowTitle(win.path) || props.app.label,
    win.minimized ? "已最小化" : win.active ? "当前窗口" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
// 菜单先卸载，再切窗；否则 Reka 把焦点还给旧窗口，旧窗会立即抢回层级。
let pending: (() => void) | undefined;
function finishSelection(event: Event) {
  if (!pending) return;
  event.preventDefault();
  const action = pending;
  pending = undefined;
  action();
}
</script>

<template>
  <ContextMenuRoot :open="open" @update:open="$emit('menu', $event)">
    <div
      class="dock-slot relative shrink-0"
      @pointerenter="$emit('tip', $event, app.label)"
      @pointerleave="$emit('hideTip')"
      @focusin="$emit('tip', $event, app.label)"
      @focusout="$emit('hideTip')"
    >
      <ContextMenuTrigger as-child>
        <button
          type="button"
          :data-dock-app="app.path"
          :data-dock-pinned="pinned"
          :data-dock-open="windows.length > 0"
          :data-minimized="target?.minimized"
          class="rx-glass-target dock-item relative focus-visible:-outline-offset-2"
          :data-glass-selected="target?.active ? '' : undefined"
          :aria-label="actionLabel()"
          :aria-pressed="!!target?.active"
          aria-haspopup="menu"
          :aria-expanded="open"
          @mousedown.left.prevent
          @click="selectApp"
          @keydown.shift.f10.prevent="$emit('menu', true)"
          @keydown.context-menu.prevent="$emit('menu', true)"
        >
          <AppIcon :app="app" class="rx-glass-icon" />
        </button>
      </ContextMenuTrigger>
      <span
        v-if="windows.length"
        aria-hidden="true"
        data-dock-running
        class="pointer-events-none absolute -bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current"
      />
    </div>
    <ContextMenuPortal>
      <ContextMenuContent
        class="z-[900] min-w-40 max-w-64 rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg"
        :collision-padding="12"
        @close-auto-focus="finishSelection"
      >
        <ContextMenuItem
          v-for="win in windows"
          :key="win.id"
          class="flex min-h-8 items-center gap-2 rounded-lg px-2 outline-none data-highlighted:bg-accent-soft data-highlighted:text-accent"
          @select="pending = () => $emit('activate', win.id)"
        >
          <Check v-if="win.active" :size="14" aria-hidden="true" />
          <span class="truncate">{{ windowLabel(win) }}</span>
        </ContextMenuItem>
        <template v-if="!studioProjectId(app.path)">
          <ContextMenuSeparator class="my-1 h-px bg-line" />
          <ContextMenuItem
            class="flex min-h-8 items-center rounded-lg px-2 outline-none data-highlighted:bg-accent-soft data-highlighted:text-accent"
            @select="$emit('pin')"
          >
            {{ pinned ? "取消任务栏优先排列" : "在任务栏优先排列" }}
          </ContextMenuItem>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </ContextMenuRoot>
</template>
<style scoped>
.rx-glass-icon {
  transform-origin: bottom center;
}
@media (prefers-reduced-motion: no-preference) {
  .rx-glass-icon {
    transition:
      transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1),
      box-shadow 0.28s ease;
  }
  .dock-slot:has(:focus-visible) .rx-glass-icon {
    transform: translateY(-5px) scale(1.16);
  }
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .dock-slot:hover {
    z-index: 2;
  }
  .dock-slot:hover .rx-glass-icon {
    transform: translateY(-5px) scale(1.16);
    box-shadow: 0 10px 20px #0f172a47;
  }
  .dock-item:active .rx-glass-icon {
    transform: translateY(-2px) scale(1.04);
  }
}
</style>
