<script setup lang="ts">
import { useRoute } from "vue-router";
import { layouts, TLayoutKey } from "@/layouts";

const route = useRoute();
const layout = ref<TLayoutKey>("IndexLayout");
watch(
  () => route,
  (newRoute) => {
    if (layout.value !== newRoute.meta.layout) {
      layout.value = (newRoute.meta.layout || "IndexLayout") as TLayoutKey;
    }
  },
  {
    immediate: true,
    deep: true,
  }
);
</script>

<template>
  <!-- 禁用右键菜单 -->
  <div @contextmenu="(e) => e.preventDefault()">
    <n-message-provider>
      <component :is="layouts[layout]" />
    </n-message-provider>
  </div>
</template>
