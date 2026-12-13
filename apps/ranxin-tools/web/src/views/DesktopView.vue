<script setup lang="ts">
import { ref } from "vue";
import AppIcon from "@/desktop/AppIcon.vue";
import { apps, legacyAppIcon } from "@/desktop/apps";
import DesktopContextMenu from "@/desktop/DesktopContextMenu.vue";
import { createDesktop } from "@/desktop/runtime";
import type { AppId } from "@/desktop/types";
import WindowFrame from "@/desktop/WindowFrame.vue";
import { getToolsList } from "@/registry/tools";

const desktop = createDesktop();
const desktopApps = Object.values(apps).filter((app) => !app.parentId);
const contextMenu = ref<{ x: number; y: number; appId?: AppId } | null>(null);
function showMenu(event: MouseEvent, appId?: AppId) {
  const target = event.target;
  if (
    !appId &&
    target instanceof Element &&
    target.closest("button, a, input, textarea, [data-app-window]")
  )
    return;
  event.preventDefault();
  contextMenu.value = { x: event.clientX, y: event.clientY, appId };
}
function openFromMenu() {
  if (contextMenu.value?.appId) desktop.open(contextMenu.value.appId, undefined, "desktop");
  contextMenu.value = null;
}
function showDesktop() {
  for (const win of desktop.windows) win.minimized = true;
  contextMenu.value = null;
}
const migrated = new Set([
  "dnf-auction-calculator",
  "prompt-composer",
  "scene-manager",
  "gilbert-obfuscator",
  "config-hub",
]);
const legacy = getToolsList().filter((tool) => !migrated.has(tool.id));
</script>
<template>
  <main
    class="desktop relative min-h-screen overflow-x-hidden text-slate-800"
    @contextmenu="showMenu($event)"
  >
    <!-- 右下角角色立绘：随视口等比缩放，不参与交互 -->
    <img
      src="/desktop-character.webp"
      alt=""
      aria-hidden="true"
      draggable="false"
      class="desktop-character pointer-events-none absolute bottom-0 right-0 z-0 select-none"
    >
    <header
      class="relative z-10 flex items-center justify-between px-6 pt-6 text-sm font-semibold text-slate-700 sm:px-10"
    >
      <span>Ranxin</span><span class="opacity-75">TOOLS · 工作台</span>
    </header>
    <section class="relative z-10 mx-auto max-w-6xl px-6 pt-16 sm:px-10">
      <p class="text-sm font-medium tracking-widest text-slate-500">YOUR CREATIVE SPACE</p>
      <h1 class="mt-2 text-4xl font-semibold sm:text-5xl">今天，想做点什么？</h1>
      <p class="mt-3 text-sm text-slate-600">打开一个应用，开始你的工作。</p>
      <div class="mt-12 grid grid-cols-3 gap-x-4 gap-y-8 sm:grid-cols-5 md:grid-cols-7">
        <button
          v-for="app in desktopApps"
          :key="app.id"
          type="button"
          class="flex flex-col items-center gap-3 text-center"
          @click="desktop.open(app.id, undefined, 'desktop')"
          @contextmenu.stop="showMenu($event, app.id)"
        >
          <span
            :data-desktop-app="app.id"
            class="grid h-16 w-16 place-items-center overflow-hidden rounded-[20px] shadow-lg sm:h-20 sm:w-20"
            :style="{ background: app.color }"
          >
            <AppIcon :app-id="app.id" glyph-class="h-8 w-8 text-white sm:h-10 sm:w-10" />
          </span>
          <span class="text-xs font-medium">{{ app.name }}</span>
        </button>
        <router-link
          v-for="tool in legacy"
          :key="tool.id"
          :to="`/tool/${tool.id}`"
          class="flex flex-col items-center gap-3 text-center"
          ><span
            class="grid h-16 w-16 place-items-center rounded-[20px] bg-white/55 text-slate-600 shadow-lg ring-1 ring-white/70 backdrop-blur sm:h-20 sm:w-20"
          >
            <component :is="legacyAppIcon" class="h-8 w-8 sm:h-10 sm:w-10" :stroke-width="1.9" />
          </span>
          <span class="text-xs font-medium">{{ tool.name }}</span></router-link
        >
      </div>
    </section>
    <WindowFrame
      v-for="win in desktop.windows"
      :key="win.id"
      :window="win"
      :context="desktop.context(win)"
      @focus="desktop.focus(win.id)"
      @close="desktop.close(win.id)"
      @minimize="win.minimized = true"
    />
    <DesktopContextMenu
      v-if="contextMenu"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :app-name="contextMenu.appId ? apps[contextMenu.appId].name : undefined"
      @close="contextMenu = null"
      @open="openFromMenu"
      @show-desktop="showDesktop"
    />
    <nav
      v-if="desktop.windows.length"
      aria-label="已打开的应用"
      class="fixed bottom-5 left-1/2 z-30 flex max-w-[92vw] -translate-x-1/2 gap-2 overflow-visible rounded-[24px] border border-white/25 bg-slate-700/55 px-3 py-2.5 shadow-[0_12px_40px_rgba(15,23,42,0.38)] backdrop-blur-xl"
    >
      <button
        v-for="win in desktop.windows"
        :key="win.id"
        type="button"
        class="dock-item relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-white shadow-md"
        :data-dock-app="win.appId"
        :style="{ background: apps[win.appId].color }"
        :aria-label="`切换到${apps[win.appId].name}`"
        @click="desktop.toggle(win.id)"
      >
        <AppIcon :app-id="win.appId" glyph-class="h-6 w-6" />
        <!-- iOS 风格 hover 名称气泡 -->
        <span
          class="dock-tip pointer-events-none absolute -top-9 left-1/2 whitespace-nowrap rounded-lg bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg backdrop-blur"
        >
          {{ apps[win.appId].name }}
        </span>
        <!-- 运行指示点 -->
        <span
          class="pointer-events-none absolute -bottom-2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-white shadow"
        />
      </button>
    </nav>
  </main>
</template>
<style scoped>
.desktop {
  background:
    url("/desktop-bg.svg") center center / cover no-repeat fixed,
    linear-gradient(135deg, #f6f3f7 0%, #ece8f1 46%, #e3e0ec 100%);
}

/* 右下角立绘：以视口高度为基准等比缩放，窄屏时收敛避免遮挡图标区 */
.desktop-character {
  width: auto;
  height: min(92vh, 1000px);
  max-width: 78vw;
  object-fit: contain;
  object-position: bottom right;
  opacity: 0.96;
  filter: drop-shadow(0 18px 40px rgba(60, 50, 90, 0.12));
}
@media (max-width: 640px) {
  .desktop-character {
    height: min(58vh, 560px);
    max-width: 92vw;
    opacity: 0.55;
  }
}

/* iOS 风格 dock：hover 放大并上浮，名称气泡跟随淡入 */
.dock-item {
  transform-origin: bottom center;
  transition:
    transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1),
    box-shadow 0.28s ease;
}
.dock-item:hover {
  z-index: 10;
  transform: translateY(-5px) scale(1.16);
  box-shadow: 0 10px 20px rgba(15, 23, 42, 0.28);
}
.dock-tip {
  /* 水平居中只在这里用 transform 控制，避免与 Tailwind 的 translate 属性叠加 */
  transform: translateX(-50%);
  transition:
    opacity 0.18s ease,
    transform 0.28s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.dock-item:hover .dock-tip {
  opacity: 1;
  transform: translateX(-50%) translateY(-2px);
}
</style>
