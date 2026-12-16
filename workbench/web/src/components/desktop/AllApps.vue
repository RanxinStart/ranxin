<script setup lang="ts">
import { LayoutGrid, Pin, PinOff, Search } from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, nextTick, ref, watch } from "vue";
import { desktopApps, groups } from "./desktopApps";

defineProps<{ pinned: string[] }>();
const emit = defineEmits<{ launch: [path: string]; pin: [path: string]; remove: [path: string] }>();
const open = ref(false),
  search = ref(""),
  active = ref(0);
const field = ref<HTMLInputElement>();
const results = ref<HTMLElement>();
const visible = computed(() =>
  groups.flatMap((g) => {
    const children = desktopApps.filter(
      (a) =>
        g.paths.includes(a.path) &&
        [g.name, a.label, a.path]
          .join(" ")
          .toLowerCase()
          .includes(search.value.trim().toLowerCase()),
    );
    return children.length ? [{ name: g.name, children }] : [];
  }),
);
const entries = computed(() => visible.value.flatMap((g) => g.children));
watch([open, search], () => {
  active.value = 0;
  if (!open.value) search.value = "";
});
function launch(path: string) {
  open.value = false;
  emit("launch", path);
}
function handle(event: KeyboardEvent) {
  if (event.isComposing || !entries.value.length) return;
  if (event.key === "Enter") {
    const app = entries.value[active.value];
    if (app) launch(app.path);
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    const count = entries.value.length;
    active.value = (active.value + (event.key === "ArrowDown" ? 1 : -1) + count) % count;
    void nextTick(() =>
      results.value?.querySelector('[data-current="true"]')?.scrollIntoView({ block: "nearest" }),
    );
  } else return;
  event.preventDefault();
  event.stopPropagation();
}
</script>
<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        aria-label="更多"
        title="更多应用"
        class="group flex flex-col items-center gap-2.5 self-start rounded-xl"
      >
        <span
          class="grid size-[clamp(48px,8.5cqw,72px)] place-items-center rounded-[27%] border border-white/60 bg-surface/60 text-ink-soft shadow-sm backdrop-blur-sm motion-safe:transition-transform motion-safe:group-hover:-translate-y-1"
          ><LayoutGrid class="size-1/2" :stroke-width="1.6" /></span
        >
        <span class="text-[13px] font-medium group-hover:text-accent">更多</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="center"
        :collision-padding="12"
        :side-offset="10"
        class="more-panel z-[500] flex max-h-[min(32rem,var(--reka-popover-content-available-height))] w-[min(30rem,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-line bg-surface/95 p-3 text-ink shadow-xl backdrop-blur-xl"
        @open-auto-focus.prevent="field?.focus()"
      >
        <div class="flex items-center gap-2 border-b border-line px-2 pb-2">
          <Search :size="16" class="text-ink-soft" />
          <input
            ref="field"
            v-model="search"
            type="search"
            aria-label="搜索全部应用"
            placeholder="搜索全部应用"
            class="min-w-0 flex-1 bg-transparent py-1 outline-none"
            @keydown="handle"
          ><span class="text-xs text-ink-soft">{{ entries.length }} 项</span>
        </div>
        <div ref="results" class="min-h-0 overflow-y-auto overscroll-contain">
          <section
            v-for="group in visible"
            :key="group.name"
            class="grid gap-x-3 py-1 sm:grid-cols-2"
          >
            <h3 class="col-span-full px-2 py-1.5 text-xs text-ink-soft">{{ group.name }}</h3>
            <div
              v-for="app in group.children"
              :key="app.path"
              class="flex items-center gap-1 rounded-lg"
              :data-current="app === entries[active]"
              :class="{ 'bg-accent-soft': app === entries[active] }"
              @pointermove="active = entries.indexOf(app)"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-2 text-left text-[13px]"
                @click="launch(app.path)"
              >
                <span
                  :class="app.colors"
                  :data-desktop-app="app.path"
                  class="grid size-7 place-items-center rounded-lg bg-linear-to-br text-white"
                  ><component :is="app.icon" :size="16" /></span
                >{{ app.label }}
              </button>
              <button
                type="button"
                class="grid size-9 place-items-center rounded-lg text-ink-soft hover:bg-surface"
                :aria-label="(pinned.includes(app.path) ? '取消固定' : '固定') + app.label"
                :aria-pressed="pinned.includes(app.path)"
                @click="
                  pinned.includes(app.path) ? emit('remove', app.path) : emit('pin', app.path)
                "
              >
                <Pin
                  v-if="pinned.includes(app.path)"
                  class="fill-accent/20 text-accent"
                  :size="15"
                />
                <PinOff v-else :size="15" />
              </button>
            </div>
          </section>
          <p v-if="!entries.length" class="p-5 text-center text-sm text-ink-soft">没有匹配的应用</p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
<style scoped>
.more-panel {
  transform-origin: var(--reka-popover-content-transform-origin);
}
@media (prefers-reduced-motion: no-preference) {
  .more-panel[data-state="open"] {
    animation: open-apps 0.28s cubic-bezier(0.16, 1, 0.3, 1.06);
  }
  .more-panel[data-state="closed"] {
    animation: close-apps 0.16s cubic-bezier(0.4, 0, 1, 1);
  }
}
@keyframes open-apps {
  from {
    transform: scale(0.88);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}
@keyframes close-apps {
  from {
    transform: scale(1);
    opacity: 1;
  }
  to {
    transform: scale(0.9);
    opacity: 0;
  }
}
</style>
