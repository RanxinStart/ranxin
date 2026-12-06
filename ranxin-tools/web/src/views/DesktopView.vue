<script setup lang="ts">
import { apps } from "@/desktop/apps";
import { createDesktop } from "@/desktop/runtime";
import WindowFrame from "@/desktop/WindowFrame.vue";
import { getToolsList } from "@/registry/tools";

const desktop = createDesktop();
const legacy = getToolsList().filter((tool) => tool.id !== "dnf-auction-calculator");
</script>
<template>
  <main class="desktop min-h-screen overflow-x-hidden text-white">
    <header class="flex items-center justify-between px-6 pt-6 text-sm font-semibold sm:px-10">
      <span>Ranxin</span><span class="opacity-80">TOOLS · 工作台</span>
    </header>
    <section class="mx-auto max-w-6xl px-6 pt-16 sm:px-10">
      <p class="text-sm text-white/70">YOUR CREATIVE SPACE</p>
      <h1 class="mt-2 text-4xl font-semibold sm:text-5xl">今天，想做点什么？</h1>
      <p class="mt-3 text-sm text-white/75">打开一个应用，开始你的工作。</p>
      <div class="mt-12 grid grid-cols-3 gap-x-4 gap-y-8 sm:grid-cols-5 md:grid-cols-7">
        <button
          v-for="app in apps"
          :key="app.id"
          type="button"
          class="flex flex-col items-center gap-3 text-center"
          @click="desktop.open(app.id)"
        >
          <span
            class="grid h-16 w-16 place-items-center rounded-[20px] text-2xl font-semibold shadow-lg sm:h-20 sm:w-20"
            :style="{ background: app.color }"
            >{{
              app.icon
            }}</span
          ><span class="text-xs font-medium">{{ app.name }}</span>
        </button>
        <router-link
          v-for="tool in legacy"
          :key="tool.id"
          :to="`/tool/${tool.id}`"
          class="flex flex-col items-center gap-3 text-center"
          ><span
            class="grid h-16 w-16 place-items-center rounded-[20px] bg-white/20 text-2xl shadow-lg backdrop-blur sm:h-20 sm:w-20"
            >✦</span
          ><span class="text-xs font-medium">{{ tool.name }}</span></router-link
        >
      </div>
    </section>
    <WindowFrame
      v-for="win in desktop.windows"
      v-show="!win.minimized"
      :key="win.id"
      :window="win"
      :context="desktop.context(win)"
      @focus="desktop.focus(win.id)"
      @close="desktop.close(win.id)"
      @minimize="win.minimized = true"
    />
    <nav
      v-if="desktop.windows.length"
      aria-label="已打开的应用"
      class="fixed bottom-4 left-1/2 z-30 flex max-w-[90vw] -translate-x-1/2 gap-2 overflow-auto rounded-2xl bg-white/30 p-2 shadow-xl backdrop-blur-xl"
    >
      <button
        v-for="win in desktop.windows"
        :key="win.id"
        type="button"
        class="min-w-10 rounded-xl bg-white/90 px-3 py-2 text-sm text-slate-800"
        :aria-label="`切换到${apps[win.appId].name}`"
        @click="desktop.focus(win.id)"
      >
        {{ apps[win.appId].icon }}
      </button>
    </nav>
  </main>
</template>
<style scoped>
.desktop {
  background:
    radial-gradient(ellipse at 12% 10%, #91b5e9 0, transparent 48%),
    radial-gradient(ellipse at 88% 82%, #e79e9a 0, transparent 50%),
    linear-gradient(130deg, #485f9a, #a88fbd 60%, #d98f87);
}
</style>
