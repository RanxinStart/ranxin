<script setup lang="ts">
import { LogoGameControllerB, IosSettings, IosBulb, IosSnow, IosGitNetwork, IosPulse } from "@vicons/ionicons4";
import { isDev } from "@/utils/env";
import { FunctionGenView } from "@stardev/fn-component-gen";
</script>

<template>
  <div class="flex flex-col h-screen overflow-hidden" style="transform: translateZ(0)">
    <TitleBar />
    <div class="flex flex-1 overflow-hidden">
      <aside class="sidebar w-[80px] flex flex-col items-center pt-4 bg-[var(--color-bg-deep)] shadow-[1px_0_4px_rgba(0,0,0,0.4)] border-r border-[var(--color-border-purple)] relative z-10 border-t-0">
        <router-link to="/" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="LogoGameControllerB" :size="30" />
          <span>{{ $t("menu.item.game") }}</span>
        </router-link>
        <router-link to="/tools/cirno-mod" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="IosSnow" :size="30" />
          <span>{{ $t("menu.item.cirno_mod") }}</span>
        </router-link>
        <router-link to="/network" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="IosPulse" :size="30" />
          <span>{{ $t("menu.item.network") }}</span>
        </router-link>
        <router-link to="/architecture" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="IosGitNetwork" :size="30" />
          <span>{{ $t("menu.item.architecture") }}</span>
        </router-link>
        <router-link to="/settings" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="IosSettings" :size="30" />
          <span>{{ $t("menu.item.settings") }}</span>
        </router-link>
        <router-link v-if="isDev" to="/test" class="menu-item flex flex-col items-center justify-center w-[60px] h-[60px] mb-3 text-[var(--text-color-2)] rounded-lg transition-all duration-300 no-underline hover:text-[var(--color-primary)] hover:bg-[var(--color-bg-pink-subtle)]">
          <RIcon :icon="IosBulb" :size="30" />
          <span>{{ $t("menu.item.test") }}</span>
        </router-link>
      </aside>

      <main class="main-content flex-1 pt-5 pr-3 h-screen overflow-y-auto box-border pl-3 bg-[var(--bg-color)]">
        <router-view v-slot="{ Component }">
          <keep-alive>
            <component :is="Component" />
          </keep-alive>
        </router-view>
      </main>
    </div>
    <FunctionGenView />
  </div>
</template>

<style lang="scss" scoped>
.menu-item {
  &.router-link-active {
    color: var(--color-text-white);
    background: linear-gradient(135deg, var(--color-primary), var(--color-secondary));
    box-shadow: 0 4px 15px var(--color-shadow-pink);
  }
}
</style>
