<script setup lang="ts">
import { computed, onUnmounted, provide, ref, shallowReactive, watch } from "vue";
import {
  type RouteLocationNormalizedLoaded,
  routeLocationKey,
  routerKey,
  routerViewLocationKey,
  START_LOCATION,
} from "vue-router";
import { findWindowApp } from "@/components/desktop/desktopApps";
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
  <RouterView v-else-if="props.id === '/studio'" name="catalog" />
  <RouterView v-else />
</template>
