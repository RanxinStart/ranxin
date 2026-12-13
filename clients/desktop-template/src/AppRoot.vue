<script setup lang="ts">
import { RouterLink, RouterView } from "vue-router";
import { useAppearance } from "@/composables/useAppearance";

const productName = __DESKTOP_NAME__;
const { mode } = useAppearance();
</script>
<template>
  <div class="grid min-h-dvh grid-cols-[208px_1fr]">
    <aside class="flex flex-col gap-10 border-r border-line bg-panel px-4 py-8">
      <div class="flex items-center gap-3 px-2">
        <span
          class="grid size-8 shrink-0 place-items-center rounded-lg bg-brand font-semibold text-panel"
          aria-hidden="true"
          >{{
            productName.slice(0, 1)
          }}</span
        >
        <strong class="truncate" :title="productName">{{ productName }}</strong>
      </div>
      <nav class="grid gap-2 text-sm" aria-label="应用导航">
        <RouterLink
          exact-active-class="bg-tint font-semibold text-brand"
          class="rounded-lg px-4 py-3 hover:text-brand"
          to="/"
          >运行环境</RouterLink
        >
        <RouterLink
          exact-active-class="bg-tint font-semibold text-brand"
          class="rounded-lg px-4 py-3 hover:text-brand"
          to="/settings"
          >外观设置</RouterLink
        >
      </nav>
      <span class="mt-auto px-2 text-xs text-muted">{{
        mode === "dark" ? "深色外观" : "浅色外观"
      }}</span>
    </aside>
    <main class="mx-auto w-full max-w-4xl p-12"><RouterView /></main>
  </div>
</template>
