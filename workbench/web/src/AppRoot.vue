<script setup lang="ts">
import { RouterView, useRoute } from "vue-router";
import WorkbenchView from "@/views/WorkbenchView.vue";

const route = useRoute();
</script>

<template>
  <div class="flex h-dvh min-h-0 flex-col overflow-hidden bg-paper text-ink">
    <header
      class="flex h-14 shrink-0 items-center justify-between border-t-4 border-ink border-b border-line px-4 sm:px-6"
    >
      <div class="flex items-baseline gap-3">
        <span class="font-serif text-lg font-semibold">创作工作台</span>
        <span class="hidden text-xs text-ink-soft sm:inline">任务、版本与作品</span>
      </div>
      <span class="text-xs text-ink-soft">本地工作台</span>
    </header>
    <main class="flex min-h-0 flex-1 overflow-hidden">
      <aside
        class="min-h-0 w-full shrink-0 border-r border-line md:w-64 lg:w-72"
        :class="route.params.id ? 'hidden md:flex md:flex-col' : 'flex flex-col'"
      >
        <WorkbenchView />
      </aside>
      <section
        class="min-h-0 min-w-0 flex-1"
        :class="route.params.id ? 'flex flex-col' : 'hidden md:flex md:flex-col'"
      >
        <RouterView />
      </section>
    </main>
  </div>
</template>
