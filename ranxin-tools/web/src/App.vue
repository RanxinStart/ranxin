<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
import { computed } from "vue";
import { useRoute } from "vue-router";
import ToastContainer from "@/components/ToastContainer.vue";
import UtilityDock from "@/components/UtilityDock.vue";

const route = useRoute();
// 工具坞仅在工作台主视图显示，嵌入视图（/embed/*）不挂载
const showDock = computed(() => !route.path.startsWith("/embed"));
</script>

<template>
  <FunctionGenView />
  <router-view />
  <UtilityDock v-if="showDock" />
  <ToastContainer />
</template>
