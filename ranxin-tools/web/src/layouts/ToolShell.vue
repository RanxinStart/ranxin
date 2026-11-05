<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";

const route = useRoute();
const isTool = computed(() => route.path.startsWith("/tool/"));
</script>

<template>
  <div class="relative z-10 flex min-h-screen flex-col">
    <header class="w-full">
      <div
        class="mx-auto flex h-[68px] w-full items-center justify-between px-5 sm:px-6"
        :class="isTool ? 'max-w-[1280px]' : 'max-w-[980px]'"
      >
        <router-link to="/" class="group flex items-baseline gap-2">
          <span
            class="text-[11px] tracking-[0.34em] text-moon-dim transition-colors group-hover:text-moon"
          >
            RANXIN
          </span>
          <span class="text-[11px] font-semibold tracking-[0.34em] text-gold">TOOLS</span>
        </router-link>

        <router-link
          v-if="isTool"
          to="/"
          class="text-[11px] tracking-[0.2em] text-moon-mute transition-colors hover:text-sakura"
        >
          ← 返回大厅
        </router-link>
        <div v-else class="text-[11px] tracking-[0.2em] text-moon-mute">UTILITIES · CHAPTER 01</div>
      </div>
      <div class="mx-auto w-full px-5 sm:px-6" :class="isTool ? 'max-w-[1280px]' : 'max-w-[980px]'">
        <div class="h-px w-full bg-gold-line" />
      </div>
    </header>

    <main
      class="mx-auto w-full flex-1 px-5 pb-16 pt-2 sm:px-6"
      :class="isTool ? 'max-w-[1280px]' : 'max-w-[980px]'"
    >
      <router-view v-slot="{ Component }">
        <transition name="page-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <footer
      class="mx-auto flex w-full items-center gap-5 pb-10 px-5 sm:px-6"
      :class="isTool ? 'max-w-[1280px]' : 'max-w-[980px]'"
    >
      <span class="font-serif text-[13px] italic tracking-[0.16em] text-moon-mute">
        Ranxin Dimension
      </span>
      <span class="h-px flex-1 bg-gradient-to-r from-gold-line to-transparent" />
      <span class="text-[10px] tracking-[0.22em] text-moon-mute">TOOLS / 2026</span>
    </footer>
  </div>
</template>
