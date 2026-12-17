<script setup lang="ts">
import { ArrowLeft } from "@lucide/vue";
import { computed, onUnmounted, provide, ref, shallowReactive, watch } from "vue";
import {
  type RouteLocationNormalizedLoaded,
  routeLocationKey,
  routerKey,
  routerViewLocationKey,
  START_LOCATION,
} from "vue-router";
import { findWindowApp, studioProjectId } from "@/components/desktop/desktopApps";
import { validDir } from "@/composables/useWorkspace";
import { paneRouter } from "@/router";

const props = defineProps<{ id: string; path: string; active: boolean; visible: boolean }>();
const emit = defineEmits<{
  open: [path: string];
  update: [path: string];
}>();
const router = paneRouter(),
  loading = ref(true),
  error = ref("");
// Mirror Vue Router's injection contract inside a window, without touching browser history.
const route = {} as RouteLocationNormalizedLoaded;
for (const key in START_LOCATION) {
  Object.defineProperty(route, key, {
    enumerable: true,
    get: () => router.currentRoute.value[key as keyof RouteLocationNormalizedLoaded],
  });
}
provide(routerKey, router);
provide(routeLocationKey, shallowReactive(route));
provide(routerViewLocationKey, router.currentRoute);
provide(
  "v5WindowActive",
  computed(() => props.active),
);
provide(
  "v5WindowVisible",
  computed(() => props.visible),
);
provide(
  "v5Project",
  computed({
    get: () => validDir(router.currentRoute.value.query.project),
    set: (dir: string) => {
      void router.push({
        path: router.currentRoute.value.path,
        query: { project: dir || undefined },
      });
    },
  }),
);
router.beforeEach((to) => {
  if (findWindowApp(to.path)?.path !== props.id) {
    emit("open", to.fullPath);
    return false;
  }
});
router.afterEach((to, _from, failure) => {
  if (!failure) {
    loading.value = false;
    emit("update", to.fullPath);
  }
});
watch(
  () => props.path,
  async (path) => {
    if (router.currentRoute.value.fullPath === path) return;
    try {
      error.value = "";
      await router.replace(path);
    } catch {
      error.value = "无法加载应用，请重新打开。";
    }
  },
  { immediate: true },
);
onUnmounted(() => {
  router.options.history.destroy();
});
</script>
<template>
  <div v-if="error" role="alert" class="p-6 text-ochre">{{ error }}</div>
  <div v-else-if="loading" class="p-6 text-ink-soft">正在打开…</div>
  <div
    v-else-if="props.id === '/studio' || studioProjectId(props.id)"
    class="@container flex h-full min-w-0 overflow-hidden"
  >
    <div
      class="min-h-0 min-w-0"
      :class="
        route.params.id
          ? 'hidden @min-[920px]:block w-64 shrink-0 border-r border-line bg-surface/65'
          : 'flex flex-1'
      "
    >
      <RouterView name="catalog" />
    </div>
    <section v-if="route.params.id" class="flex min-h-0 min-w-0 flex-1 flex-col">
      <RouterLink
        to="/studio"
        class="flex items-center gap-2 bg-surface p-2 text-xs text-accent @min-[920px]:hidden"
        ><ArrowLeft :size="14" />创作空间</RouterLink
      >
      <div class="min-h-0 flex-1"><RouterView /></div>
    </section>
  </div>
  <RouterView v-else />
</template>
