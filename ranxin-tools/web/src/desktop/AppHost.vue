<script setup lang="ts">
import { defineAsyncComponent, provide } from "vue";
import { apps } from "./apps";
import { type AppContext, type AppWindow, appContextKey } from "./types";

const props = defineProps<{ window: AppWindow; context: AppContext }>();
provide(appContextKey, props.context);
const component = defineAsyncComponent(apps[props.window.appId].component);
</script>
<template>
  <component :is="component" />
</template>
