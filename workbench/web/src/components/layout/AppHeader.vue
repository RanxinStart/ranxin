<script setup lang="ts">
import { RouterLink } from "vue-router";
</script>

<template>
  <header class="border-t-[5px] border-ink">
    <div
      class="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-x-8 gap-y-3 px-6 pb-5 pt-6"
    >
      <div>
        <RouterLink
          to="/"
          class="font-mono text-[10px] tracking-[0.32em] text-ink-soft transition-colors hover:text-green"
        >
          RANXIN / PERSONAL WORKBENCH
        </RouterLink>
        <div class="mt-1.5 font-serif text-xl tracking-tight text-ink">本地创作工作台</div>
      </div>
      <div class="flex items-center gap-5 font-mono text-[11px] text-ink-soft">
        <RouterLink to="/" class="transition-colors hover:text-green">任务索引</RouterLink>
        <span class="hidden h-3 w-px bg-line sm:block" aria-hidden="true" />
        <span class="hidden sm:inline">127.0.0.1</span>
      </div>
    </div>
    <div class="h-px bg-line" aria-hidden="true" />
  </header>
</template>
