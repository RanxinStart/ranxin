<script setup lang="ts">
import { Check, Grip, Minus, Plus, RotateCcw, Settings2 } from "@lucide/vue";
import { useEventListener } from "@vueuse/core";
import { computed, inject, type Ref, ref } from "vue";
import AppContextMenu from "@/components/base/AppContextMenu.vue";
import { useWindowCommands } from "@/composables/useWindowCommands";
import { reorderApp } from "@/lib/appOrder";
import { usePreference } from "@/lib/desktopPreferences";
import { forgetMediaWindow } from "@/lib/mediaViewer";
import AllApps from "./AllApps.vue";
import AppIcon from "./AppIcon.vue";
import { defaultDesktopPins, desktopApps, desktopPinsKey, validPins } from "./desktopApps";

const requestWindow = useWindowCommands();
function launch(path: string) {
  if (path === "/images" || path === "/video") forgetMediaWindow(path);
  requestWindow({ type: "open", target: target(path) });
}
const project = inject<Ref<string>>("v5Project", ref(""));
function target(path: string) {
  return project.value &&
    ["/overview", "/map", "/health", "/jobs", "/git", "/services"].includes(path)
    ? { path, query: { project: project.value } }
    : path;
}
const defaults = defaultDesktopPins;
const order = usePreference(desktopPinsKey, defaults);
const editing = ref(false);
const pins = computed(() =>
  validPins(order.value).flatMap((path) => {
    const app = desktopApps.find((item) => item.path === path);
    return app ? [app] : [];
  }),
);
const available = computed(() => desktopApps.filter((app) => !pins.value.includes(app)));
function pin(path: string) {
  if (!editing.value || !available.value.some((app) => app.path === path)) return;
  order.value = [...pins.value.map((item) => item.path), path];
}
function remove(path: string) {
  if (!editing.value) return;
  order.value = pins.value.filter((app) => app.path !== path).map((app) => app.path);
}
const grid = ref<HTMLElement>();
const drag = ref<{ path: string; pointer: number; x: number; y: number; hover?: string }>();
const announcement = ref("");
function toggleEditing() {
  editing.value = !editing.value;
  drag.value = undefined;
  announcement.value = "";
}
function beginCustomization() {
  if (!editing.value) toggleEditing();
}
defineExpose({ beginCustomization });
function move(source: string, target: string) {
  const next = reorderApp(
    pins.value.map((app) => app.path),
    source,
    target,
  );
  if (!next) return;
  order.value = next;
  const app = desktopApps.find((item) => item.path === source);
  announcement.value = app ? `${app.label}移到第 ${next.indexOf(source) + 1} 位` : "";
}
function appItems(path: string) {
  return editing.value
    ? [{ id: "unpin", label: "从常用应用中移除", icon: Minus, select: () => remove(path) }]
    : [
        { id: "open", label: "打开应用", select: () => launch(path) },
        { id: "customize", label: "自定义常用应用", icon: Settings2, select: toggleEditing },
      ];
}
function beginDrag(event: PointerEvent, path: string) {
  if (!editing.value || event.button !== 0 || !event.isPrimary) return;
  const button = event.currentTarget;
  if (!(button instanceof HTMLElement)) return;
  button.setPointerCapture(event.pointerId);
  drag.value = { path, pointer: event.pointerId, x: event.clientX, y: event.clientY };
}
function updateDrag(event: PointerEvent) {
  const state = drag.value;
  if (!state || state.pointer !== event.pointerId) return;
  if (!state.hover && Math.hypot(event.clientX - state.x, event.clientY - state.y) < 5) return;
  const target = document
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>("[data-customize-tile]");
  state.hover = target && grid.value?.contains(target) ? target.dataset.customizeTile : undefined;
}
function endDrag(event: PointerEvent, commit: boolean) {
  const state = drag.value;
  if (!state || state.pointer !== event.pointerId) return;
  if (commit) updateDrag(event);
  if (commit && state.hover) move(state.path, state.hover);
  drag.value = undefined;
}
useEventListener(window, "pointermove", updateDrag);
useEventListener(window, "pointerup", (event) => endDrag(event, true));
useEventListener(window, "pointercancel", (event) => endDrag(event, false));
useEventListener(window, "blur", () => {
  drag.value = undefined;
});
function orderKey(event: KeyboardEvent, path: string) {
  if (!editing.value || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "Escape" && drag.value) {
    event.preventDefault();
    event.stopPropagation();
    drag.value = undefined;
    return;
  }
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  const index = pins.value.findIndex((app) => app.path === path);
  const target = pins.value[index + (event.key === "ArrowLeft" ? -1 : 1)];
  if (!target) return;
  event.preventDefault();
  move(path, target.path);
}
</script>
<template>
  <section aria-label="常用应用">
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <h2 class="mr-auto text-base font-semibold">常用应用</h2>
      <button
        v-if="editing"
        type="button"
        class="flex min-h-10 items-center gap-1 rounded-lg px-2 text-xs text-ink-soft hover:bg-surface/70"
        @click="order = [...defaults]"
      >
        <RotateCcw :size="14" />恢复默认
      </button>
      <button
        type="button"
        class="flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-ink-soft hover:bg-surface/70"
        :aria-expanded="editing"
        @click="toggleEditing"
      >
        <component :is="editing ? Check : Settings2" :size="15" />{{ editing ? "完成" : "自定义" }}
      </button>
    </div>
    <p v-if="editing" class="mb-3 text-xs text-ink-soft">
      添加或移除常用应用，也可拖动图标调整顺序
    </p>
    <p class="sr-only" role="status">{{ announcement }}</p>
    <div ref="grid" class="grid grid-cols-4 gap-y-5 @min-[480px]:grid-cols-7">
      <div
        v-for="app in pins"
        :key="app.path"
        :data-customize-tile="app.path"
        :data-drop-target="drag?.hover === app.path && drag.path !== app.path ? '' : undefined"
        class="flex min-w-0 flex-col items-center rounded-xl data-[drop-target]:bg-accent-soft data-[drop-target]:ring-1 data-[drop-target]:ring-accent"
      >
        <AppContextMenu :items="appItems(app.path)" :label="app.label + '操作'">
          <button
            type="button"
            data-desktop-sort
            :aria-label="editing ? `拖动排序：${app.label}` : app.label"
            :aria-description="editing ? '也可用左右方向键调整顺序' : undefined"
            :data-order-drag="drag?.path === app.path && drag.hover ? '' : undefined"
            class="group relative flex min-w-0 max-w-full flex-col items-center gap-2 rounded-xl px-1 data-[order-drag]:opacity-45"
            :class="{
              'touch-none select-none enabled:cursor-grab enabled:active:cursor-grabbing': editing,
            }"
            @click="!editing && launch(app.path)"
            @pointerdown="beginDrag($event, app.path)"
            @lostpointercapture="endDrag($event, false)"
            @keydown="orderKey($event, app.path)"
          >
            <AppIcon
              :app="app"
              :data-desktop-app="app.path"
              class="[--rx-app-icon-size:clamp(46px,8.5cqw,64px)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-95"
            />
            <Grip
              v-if="editing"
              :size="13"
              class="absolute -top-1 -right-1 rounded bg-surface text-ink-soft"
              aria-hidden="true"
            />
            <span class="max-w-full truncate text-xs font-medium group-hover:text-accent">{{
              app.label
            }}</span>
          </button>
        </AppContextMenu>
        <div v-if="editing" class="mt-1 flex rounded-lg bg-surface/60">
          <button
            type="button"
            :aria-label="'取消固定' + app.label"
            class="grid size-9 place-items-center rounded-lg hover:bg-surface"
            @click="remove(app.path)"
          >
            <Minus :size="14" />
          </button>
        </div>
      </div>
      <AllApps @launch="launch" />
    </div>
    <div v-if="editing && available.length" class="mt-5 flex flex-wrap gap-2">
      <button
        v-for="app in available"
        :key="app.path"
        type="button"
        class="flex min-h-10 items-center gap-1 rounded-lg bg-surface/70 px-3 text-xs hover:text-accent"
        :aria-label="'添加 ' + app.label + ' 到常用应用'"
        @click="pin(app.path)"
      >
        <Plus :size="14" />{{ app.label }}
      </button>
    </div>
  </section>
</template>
