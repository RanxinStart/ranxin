<script setup lang="ts">
import { computed } from "vue";
import { apps } from "./apps";

/** 统一渲染应用图标：配置了 iconImage 就用图片，否则回退到 lucide 组件 */
const props = defineProps<{
  appId: keyof typeof apps;
  /** lucide 回退尺寸 class，例如 h-4 w-4 */
  glyphClass?: string;
}>();

const app = computed(() => apps[props.appId]);
</script>

<template>
  <span v-if="app.iconImage" class="block h-full w-full overflow-hidden rounded-[inherit]">
    <img
      :src="app.iconImage"
      :alt="app.name"
      class="h-full w-full scale-110 object-cover"
      draggable="false"
    >
  </span>
  <component :is="app.icon" v-else :class="props.glyphClass" />
</template>
