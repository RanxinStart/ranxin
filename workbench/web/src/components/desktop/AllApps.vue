<script setup lang="ts">
import { LayoutGrid, Pin, PinOff, Search } from "@lucide/vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { computed, nextTick, ref, watch } from "vue";
import AppIcon from "./AppIcon.vue";
import { desktopApps, groups } from "./desktopApps";

defineProps<{ pinned: string[] }>();
const emit = defineEmits<{ launch: [path: string]; pin: [path: string]; remove: [path: string] }>();
const open = ref(false);
const search = ref("");
const category = ref("");
const active = ref(0);
const field = ref<HTMLInputElement>();
const results = ref<HTMLElement>();
const catalog = desktopApps.map((app) => ({
  app,
  group: groups.find((group) => group.paths.includes(app.path))?.name ?? "其他",
}));
const groupNames = [...new Set(catalog.map(({ group }) => group))];
const entries = computed(() => {
  const query = search.value.trim().toLowerCase();
  return catalog
    .filter(
      ({ app, group }) =>
        (!category.value || category.value === group) &&
        [group, app.label, app.path].join(" ").toLowerCase().includes(query),
    )
    .map(({ app }) => app);
});
watch(open, (show) => {
  if (!show) {
    search.value = "";
    category.value = "";
  }
});
watch([open, search, category], () => {
  active.value = 0;
  if (results.value) results.value.scrollTop = 0;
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
        aria-label="更多 App"
        title="更多 App"
        data-more-apps
        class="group flex min-w-0 flex-col items-center gap-2 self-start rounded-xl px-1"
      >
        <AppIcon
          :app="{ icon: LayoutGrid, colors: 'from-[#7b82a7] to-[#484d78]' }"
          class="[--rx-app-icon-size:clamp(46px,8.5cqw,64px)] motion-safe:transition-transform motion-safe:group-hover:-translate-y-1 motion-safe:group-active:scale-95"
        />
        <span class="whitespace-nowrap text-xs font-medium group-hover:text-accent">更多 App</span>
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        align="center"
        :collision-padding="10"
        :side-offset="10"
        aria-label="全部 App"
        class="more-panel z-[500] flex max-h-[min(25rem,var(--reka-popover-content-available-height))] w-[min(25rem,calc(100vw-20px))] flex-col gap-2 overflow-hidden rounded-[26px] border border-line bg-surface/95 p-3 text-ink shadow-2xl backdrop-blur-xl"
        @open-auto-focus.prevent="field?.focus()"
      >
        <div class="flex h-9 shrink-0 items-center gap-2 rounded-xl bg-paper-deep px-2.5">
          <Search :size="15" class="shrink-0 text-ink-soft" />
          <input
            ref="field"
            v-model="search"
            type="search"
            aria-label="搜索全部应用"
            placeholder="搜索 App"
            class="min-w-0 flex-1 bg-transparent text-sm outline-none"
            @keydown="handle"
          >
          <span class="shrink-0 text-xs text-ink-soft">{{ entries.length }} 项</span>
        </div>
        <fieldset class="flex min-w-0 shrink-0 gap-1 overflow-x-auto pb-0.5" aria-label="应用分类">
          <button
            v-for="name in ['', ...groupNames]"
            :key="name"
            type="button"
            class="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-medium text-ink-soft hover:bg-paper-deep aria-pressed:bg-accent-soft aria-pressed:text-accent"
            :aria-pressed="category === name"
            @click="category = name"
          >
            {{ name || "全部" }}
          </button>
        </fieldset>
        <div
          ref="results"
          data-app-drawer-scroll
          class="min-h-0 overflow-y-auto overscroll-contain"
        >
          <div v-if="entries.length" data-app-drawer-grid class="app-grid grid grid-cols-4 gap-1">
            <div
              v-for="(app, i) in entries"
              :key="app.path"
              :data-current="i === active"
              class="relative min-w-0 rounded-xl data-[current=true]:bg-accent-soft"
              @pointermove="active = i"
            >
              <button
                type="button"
                :data-app-drawer-launch="app.path"
                :aria-label="'打开' + app.label"
                :title="app.label"
                class="group flex size-full min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-0.5 focus-visible:-outline-offset-2"
                @focus="active = i"
                @click="launch(app.path)"
              >
                <AppIcon
                  :app="app"
                  class="[--rx-app-icon-size:clamp(38px,12vw,50px)] motion-safe:transition-transform motion-safe:group-active:scale-95"
                />
                <span class="max-w-full truncate text-[11px] leading-tight font-medium">{{
                  app.label
                }}</span>
              </button>
              <button
                type="button"
                class="absolute top-0.5 right-0.5 grid size-6 place-items-center rounded-full border border-line bg-surface shadow-sm hover:text-accent"
                :title="pinned.includes(app.path) ? '从桌面取消固定' : '固定到桌面'"
                :aria-label="(pinned.includes(app.path) ? '取消固定' : '固定') + app.label"
                :aria-pressed="pinned.includes(app.path)"
                @focus="active = i"
                @click="
                  pinned.includes(app.path) ? emit('remove', app.path) : emit('pin', app.path)
                "
              >
                <Pin
                  v-if="pinned.includes(app.path)"
                  class="fill-accent/20 text-accent"
                  :size="12"
                />
                <PinOff v-else class="text-ink-soft" :size="12" />
              </button>
            </div>
          </div>
          <p v-else class="p-5 text-center text-sm text-ink-soft">没有匹配的应用</p>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.more-panel {
  --rx-app-row: clamp(62px, 8.5vw, 68px);
  transform-origin: var(--reka-popover-content-transform-origin);
}
.app-grid {
  grid-auto-rows: var(--rx-app-row);
}
[data-app-drawer-scroll] {
  max-block-size: calc(var(--rx-app-row) * 3 + 8px);
}
@media (max-width: 279px) {
  .app-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (prefers-reduced-transparency: reduce) {
  .more-panel {
    background: var(--color-surface);
    backdrop-filter: none;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .more-panel[data-state="open"] {
    animation: open-apps 0.23s cubic-bezier(0.16, 1, 0.3, 1.06);
  }
  .more-panel[data-state="closed"] {
    animation: close-apps 0.14s ease-in;
  }
}
@keyframes open-apps {
  from {
    transform: scale(0.93);
    opacity: 0;
  }
}
@keyframes close-apps {
  to {
    transform: scale(0.96);
    opacity: 0;
  }
}
</style>
