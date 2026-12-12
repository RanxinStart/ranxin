<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
import { RouterLink, RouterView, useRoute } from "vue-router";

const route = useRoute();
</script>

<template>
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-paper text-ink">
    <header
      class="z-10 flex h-14 shrink-0 items-center justify-between border-b border-line bg-surface/85 px-4 backdrop-blur-lg sm:px-6"
    >
      <div class="flex items-baseline gap-3">
        <RouterLink to="/" class="text-base font-semibold tracking-tight hover:text-accent">
          创作工作台
        </RouterLink>
      </div>
      <nav class="flex items-center gap-1 text-sm sm:gap-4">
        <RouterLink
          to="/map"
          class="rounded-lg px-2 py-1.5 hover:bg-accent-soft"
          active-class="bg-accent-soft text-accent"
          >项目地图</RouterLink
        >
        <RouterLink to="/" class="rounded-lg px-2 py-1.5 hover:bg-accent-soft">工作台</RouterLink>
        <RouterLink to="/rules" class="rounded-lg px-2 py-1.5 hover:bg-accent-soft"
          >规则库</RouterLink
        >
      </nav>
    </header>
    <main
      v-if="route.name === 'rules' || route.name === 'map'"
      class="min-h-0 min-w-0 flex-1 overflow-hidden"
    >
      <RouterView />
    </main>
    <main v-else class="flex min-h-0 flex-1 overflow-hidden">
      <div
        class="min-h-0 min-w-0"
        :class="
          route.params.id
            ? 'hidden shrink-0 border-r border-line bg-surface/65 md:flex md:w-56 lg:w-64'
            : 'flex flex-1'
        "
      >
        <RouterView name="catalog" />
      </div>
      <section v-if="route.params.id" class="min-h-0 min-w-0 flex-1">
        <RouterView />
      </section>
    </main>
  </div>
  <FunctionGenView />
</template>
