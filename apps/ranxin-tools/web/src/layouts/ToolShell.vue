<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { toolsRegistry } from "@/registry/tools";

const route = useRoute();
const isTool = computed(() => route.path.startsWith("/tool/"));
const isFullscreen = computed(() => {
  const match = route.path.match(/^\/tool\/([^/]+)/);
  return match ? toolsRegistry[match[1] ?? ""]?.fullscreen === true : false;
});
const isWide = computed(() => {
  const match = route.path.match(/^\/tool\/([^/]+)/);
  return match ? toolsRegistry[match[1] ?? ""]?.wide === true : false;
});
const widthCls = computed(() =>
  isFullscreen.value || isWide.value
    ? "max-w-none"
    : isTool.value
      ? "max-w-[1280px]"
      : "max-w-[980px]",
);
</script>

<template>
  <div
    class="relative z-10 flex flex-col"
    :class="isFullscreen ? 'h-screen overflow-hidden' : 'min-h-screen'"
  >
    <header v-if="!isFullscreen" class="w-full">
      <div
        class="mx-auto flex w-full items-center justify-between px-5 sm:px-6"
        :class="[widthCls, isWide ? 'h-[46px]' : 'h-[68px]']"
      >
        <router-link to="/" class="group flex items-baseline gap-2">
          <span
            class="text-[11px] tracking-[0.34em] text-ink-dim transition-colors group-hover:text-ink"
          >
            RANXIN
          </span>
          <span class="text-[11px] font-semibold tracking-[0.34em] text-gold">TOOLS</span>
        </router-link>

        <router-link
          v-if="isTool"
          to="/"
          class="text-[11px] tracking-[0.2em] text-ink-mute transition-colors hover:text-sakura"
        >
          ← 返回大厅
        </router-link>
        <div v-else class="text-[11px] tracking-[0.2em] text-ink-mute">UTILITIES · CHAPTER 01</div>
      </div>
      <div class="mx-auto w-full px-5 sm:px-6" :class="widthCls">
        <div class="h-px w-full bg-gold-line" />
      </div>
    </header>

    <main
      class="mx-auto w-full flex-1"
      :class="
        isFullscreen
          ? 'min-h-0 max-w-none overflow-hidden p-0'
          : isWide
            ? 'max-w-none px-3 pb-8 pt-1 sm:px-4'
            : [widthCls, 'px-5 pb-16 pt-2 sm:px-6']
      "
    >
      <router-view v-slot="{ Component }">
        <transition name="page-fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
    </main>

    <footer
      v-if="!isFullscreen"
      class="mx-auto flex w-full items-center gap-5 px-5 sm:px-6"
      :class="[widthCls, isWide ? 'pb-5 pt-2' : 'pb-10']"
    >
      <span class="font-serif text-[13px] italic tracking-[0.16em] text-ink-mute">
        Ranxin Dimension
      </span>
      <span class="h-px flex-1 bg-gradient-to-r from-gold-line to-transparent" />
      <span class="text-[10px] tracking-[0.22em] text-ink-mute">TOOLS / 2026</span>
    </footer>
  </div>
</template>
