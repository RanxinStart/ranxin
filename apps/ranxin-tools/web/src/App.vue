<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
import { computed } from "vue";
import { useRoute } from "vue-router";
import WriteAccessPanel from "@/auth/WriteAccessPanel.vue";
import ToastContainer from "@/components/ToastContainer.vue";
import UtilityDock from "@/components/UtilityDock.vue";
import { toolsRegistry } from "@/registry/tools";

const route = useRoute();
// 工具坞仅在工作台主视图显示；嵌入视图与全窗口工具不挂载
const isFullscreenTool = computed(() => {
  const match = route.path.match(/^\/tool\/([^/]+)/);
  return match ? toolsRegistry[match[1] ?? ""]?.fullscreen === true : false;
});
const showDock = computed(
  () => route.path !== "/" && !route.path.startsWith("/embed") && !isFullscreenTool.value,
);
</script>

<template>
  <FunctionGenView />
  <router-view />
  <UtilityDock v-if="showDock" />
  <ToastContainer />
  <WriteAccessPanel />
</template>
