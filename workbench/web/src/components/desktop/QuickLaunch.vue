<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, Minus, Plus, RotateCcw, Settings2 } from "@lucide/vue";
import { useStorage } from "@vueuse/core";
import { computed, inject, type Ref, ref } from "vue";
import type { RouteLocationRaw } from "vue-router";
import AllApps from "./AllApps.vue";
import { desktopApps } from "./desktopApps";

const open = inject<(target: RouteLocationRaw) => void>("openV5Tab");
function launch(path: string) {
  open?.(target(path));
}
const project = inject<Ref<string>>("v5Project", ref(""));
function target(path: string) {
  return project.value &&
    ["/registry", "/map", "/health", "/jobs", "/git", "/services"].includes(path)
    ? { path, query: { project: project.value } }
    : path;
}
const defaults = desktopApps.slice(0, 6).map((app) => app.path);
const order = useStorage<string[]>("ranxin:v5:desktop:pins:1", defaults);
const editing = ref(false);
const pins = computed(() =>
  [...new Set(Array.isArray(order.value) ? order.value : defaults)].flatMap((path) => {
    const app = desktopApps.find((item) => item.path === path);
    return app ? [app] : [];
  }),
);
const available = computed(() => desktopApps.filter((app) => !pins.value.includes(app)));
function pin(path: string) {
  order.value = [...pins.value.map((item) => item.path), path];
}
function remove(path: string) {
  order.value = pins.value.filter((app) => app.path !== path).map((app) => app.path);
}
function move(index: number, offset: number) {
  const paths = pins.value.map((item) => item.path);
  const [path] = paths.splice(index, 1);
  if (!path) return;
  paths.splice(index + offset, 0, path);
  order.value = paths;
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
        @click="editing = !editing"
      >
        <component :is="editing ? Check : Settings2" :size="15" />{{ editing ? "完成" : "自定义" }}
      </button>
    </div>
    <div
      class="grid gap-y-5"
      :class="
        editing
          ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,122px),1fr))]'
          : 'grid-cols-4 @min-[580px]:grid-cols-7'
      "
    >
      <div v-for="(app, i) in pins" :key="app.path" class="flex min-w-0 flex-col items-center">
        <button
          type="button"
          @click="launch(app.path)"
          class="group flex flex-col items-center gap-2.5 rounded-xl"
        >
          <span
            :class="app.colors"
            :data-desktop-app="app.path"
            class="relative grid size-[clamp(48px,8.5cqw,72px)] place-items-center overflow-hidden rounded-[27%] bg-linear-to-br text-white shadow-[0_5px_9px_-5px_#3d406a87,inset_0_1px_2px_#ffffffa0] ring-1 ring-black/5 motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-90"
          >
            <span
              aria-hidden="true"
              class="absolute -top-1/3 -left-1/3 h-full w-[145%] -rotate-25 rounded-[42%] bg-white/12"
            />
            <component :is="app.icon" class="relative size-[51%]" :stroke-width="1.75" />
          </span>
          <span class="text-[13px] font-medium group-hover:text-accent">{{ app.label }}</span>
        </button>
        <div v-if="editing" class="mt-1 flex rounded-lg bg-surface/60">
          <button
            type="button"
            :aria-label="'前移' + app.label"
            class="grid size-9 place-items-center rounded-lg hover:bg-surface disabled:opacity-30"
            :disabled="i === 0"
            @click="move(i, -1)"
          >
            <ArrowLeft :size="14" />
          </button>
          <button
            type="button"
            :aria-label="'取消固定' + app.label"
            class="grid size-9 place-items-center rounded-lg hover:bg-surface"
            @click="remove(app.path)"
          >
            <Minus :size="14" />
          </button>
          <button
            type="button"
            :aria-label="'后移' + app.label"
            class="grid size-9 place-items-center rounded-lg hover:bg-surface disabled:opacity-30"
            :disabled="i === pins.length - 1"
            @click="move(i, 1)"
          >
            <ArrowRight :size="14" />
          </button>
        </div>
      </div>
      <AllApps :pinned="pins.map((a) => a.path)" @launch="launch" @remove="remove" @pin="pin" />
    </div>
    <div v-if="editing && available.length" class="mt-5 flex flex-wrap gap-2">
      <button
        v-for="app in available"
        :key="app.path"
        type="button"
        class="flex min-h-10 items-center gap-1 rounded-lg bg-surface/70 px-3 text-xs hover:text-accent"
        @click="pin(app.path)"
      >
        <Plus :size="14" />{{ app.label }}
      </button>
    </div>
  </section>
</template>
