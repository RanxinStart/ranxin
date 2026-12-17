<script setup lang="ts">
import { type DesktopApp, studioIcons } from "./desktopApps";

defineProps<{ app: Pick<DesktopApp, "icon" | "colors"> & { path?: string } }>();
</script>

<template>
  <span
    v-if="app.path === '/studio'"
    aria-hidden="true"
    class="rx-app-icon relative grid shrink-0 grid-cols-3 grid-rows-3 gap-[6%] overflow-hidden bg-linear-to-br from-[#c2cce8]/90 to-[#9d99c7]/80 p-[calc(var(--rx-app-icon-size,32px)*0.11)] backdrop-blur-lg dark:from-[#848baa]/85 dark:to-[#585378]/90"
  >
    <span
      v-for="item in studioIcons"
      :key="item.colors"
      :class="item.colors"
      class="grid place-items-center rounded-[26%] bg-linear-to-br text-white ring-1 ring-white/25"
    >
      <component :is="item.icon" class="size-[74%]" :stroke-width="2.1" />
    </span>
  </span>
  <span
    v-else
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
