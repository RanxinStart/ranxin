<script setup lang="ts">
import type { DesktopApp } from "./desktopApps";

defineProps<{ app: Pick<DesktopApp, "icon" | "colors"> }>();
</script>

<template>
  <span
    class="rx-app-icon relative grid shrink-0 place-items-center overflow-hidden bg-linear-to-br text-white"
    :class="app.colors"
    aria-hidden="true"
  >
    <span
      class="pointer-events-none absolute inset-0 bg-linear-to-b from-white/24 to-transparent to-55%"
    />
    <component :is="app.icon" class="relative size-[53%]" :stroke-width="1.75" />
  </span>
</template>
