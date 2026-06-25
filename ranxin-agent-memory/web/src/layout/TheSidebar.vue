<template>
  <button
    class="block md:hidden fixed top-4 left-4 z-[100] rounded-lg px-3 py-2 cursor-pointer text-lg border bg-[var(--color-bg-deepest)]/90 border-[var(--color-border-pink)] text-[var(--color-primary)]"
    @click="toggleMobileMenu"
  >
    <RIcon v-if="mobileMenuOpen" :icon="CloseOutline" :size="18" />
    <RIcon v-else :icon="MenuOutline" :size="18" />
  </button>

  <div
    class="fixed inset-0 bg-black/50 z-40"
    :class="mobileMenuOpen ? 'block' : 'hidden'"
    @click="closeMobileMenu"
  ></div>

  <div class="vn-particles" ref="particlesRef">
    <div
      v-for="i in 30"
      :key="i"
      class="particle"
      :style="particleStyle(i)"
    ></div>
  </div>

  <aside
    class="sidebar min-h-screen flex flex-col fixed left-0 top-0 z-50 backdrop-blur-[10px] transition-transform duration-300 ease-in-out max-md:-translate-x-full"
    :class="{ 'max-md:translate-x-0': mobileMenuOpen }"
  >
    <div :class="tailwindStyle.sidebarHeader">
      <h1 class="vn-title mb-1" :class="tailwindStyle.sidebarTitle" :style="{ filter: 'drop-shadow(0 0 10px var(--color-shadow-pink))' }">记忆宫殿</h1>
      <p :class="tailwindStyle.sidebarSubtitle">Memory Palace</p>
    </div>

    <nav class="flex-1 py-4 max-lg:py-3">
      <router-link to="/memories" :class="[tailwindStyle.navItem, { active: $route.path === '/memories' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="BulbOutline" :size="16" />
        <span>记忆</span>
      </router-link>
      <router-link to="/project-knowledge" :class="[tailwindStyle.navItem, { active: $route.path === '/project-knowledge' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="BookOutline" :size="16" />
        <span>项目知识库</span>
      </router-link>
      <router-link to="/status" :class="[tailwindStyle.navItem, { active: $route.path === '/status' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="PulseOutline" :size="16" />
        <span>状态</span>
      </router-link>
      <router-link to="/api-keys" :class="[tailwindStyle.navItem, { active: $route.path === '/api-keys' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="KeyOutline" :size="16" />
        <span>API密钥</span>
      </router-link>
      <router-link to="/settings" :class="[tailwindStyle.navItem, { active: $route.path === '/settings' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="SettingsOutline" :size="16" />
        <span>设置</span>
      </router-link>
      <router-link to="/guide" :class="[tailwindStyle.navItem, { active: $route.path === '/guide' }]" @click="closeMobileMenu">
        <RIcon class="nav-icon" :class="tailwindStyle.navIcon" :icon="HelpCircleOutline" :size="16" />
        <span>指南</span>
      </router-link>
    </nav>

    <div :class="tailwindStyle.sidebarFooter">
      <div class="text-center mb-3">
        <span class="text-xs text-[var(--color-text-muted)]"><RIcon :icon="PersonOutline" :size="12" /> 管理员</span>
      </div>
      <button @click="logout" :class="tailwindStyle.logoutBtn">
        <span class="flex items-center gap-2"><RIcon :icon="LogOutOutline" :size="14" /> 退出</span>
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { removeToken } from '@/utils/auth'
import RIcon from '@/components/RIcon.vue'
import {
  MenuOutline, CloseOutline, BulbOutline, BookOutline,
  PulseOutline, KeyOutline, SettingsOutline, HelpCircleOutline,
  LogOutOutline, PersonOutline
} from '@vicons/ionicons5'

const tailwindStyle = {
  navItem: 'nav-item flex items-center gap-3 px-5 py-3 text-[var(--color-text-muted)] no-underline transition-all duration-300 ease-in-out relative text-sm hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-pink-subtle)] max-lg:px-4 max-lg:py-3 max-lg:text-[13px] min-[1920px]:px-6 min-[1920px]:py-4 min-[1920px]:text-[15px] min-[3840px]:px-8 min-[3840px]:py-4 min-[3840px]:text-base',
  navIcon: 'opacity-70',
  sidebarHeader: 'py-6 px-5 pb-5 text-center border-b border-[var(--color-bg-pink-subtle)] max-lg:py-5 max-lg:px-4 max-lg:pb-3 min-[1920px]:py-8 min-[1920px]:px-6 min-[1920px]:pb-6 min-[3840px]:py-10 min-[3840px]:px-8 min-[3840px]:pb-8',
  sidebarTitle: 'text-xl max-lg:text-base min-[1920px]:text-[22px] min-[3840px]:text-[26px]',
  sidebarSubtitle: 'text-[11px] text-[var(--color-text-muted)] tracking-[2px] uppercase min-[1920px]:text-xs',
  sidebarFooter: 'py-4 px-5 border-t border-[var(--color-bg-pink-subtle)]',
  logoutBtn: 'w-full bg-transparent border border-[var(--color-border-pink)] rounded-lg text-[var(--color-primary)] py-2 text-xs tracking-[2px] cursor-pointer transition-all duration-300 ease-in-out hover:bg-[var(--color-bg-pink-subtle)] hover:border-[var(--color-primary)] hover:shadow-[0_0_15px_var(--color-shadow-pink)]',
}

const router = useRouter()
const route = useRoute()
const particlesRef = ref<HTMLElement | null>(null)
const mobileMenuOpen = ref(false)

const toggleMobileMenu = () => {
  mobileMenuOpen.value = !mobileMenuOpen.value
}

const closeMobileMenu = () => {
  mobileMenuOpen.value = false
}

const particleStyle = (i: number) => {
  const seed = i * 137.508
  const x = (seed * 7) % 100
  const delay = (seed * 3) % 20
  const duration = 15 + (seed % 10)
  const size = 4 + (i % 6)
  return {
    left: `${x}%`,
    animationDelay: `${delay}s`,
    animationDuration: `${duration}s`,
    width: `${size}px`,
    height: `${size}px`,
    opacity: 0.2 + (i % 3) * 0.15,
  }
}

const logout = () => {
  removeToken()
  router.push('/login')
}
</script>

<style scoped>
.sidebar {
  width: var(--sidebar-width, 220px);
  background: var(--color-bg-input-dark);
  border-right: 1px solid var(--color-bg-pink);
}

.nav-item::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background: linear-gradient(180deg, var(--color-primary), var(--color-secondary));
  opacity: 0;
  transition: opacity 0.3s ease;
}

.nav-item.active::before {
  opacity: 1;
}

.nav-item.active {
  color: var(--color-primary);
  background: var(--color-bg-pink-subtle);
}

.nav-item.active .nav-icon {
  opacity: 1;
  animation: icon-pulse 2s ease-in-out infinite;
}

@keyframes icon-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.2); }
}

@media (min-width: 1920px) {
  :root {
    --sidebar-width: 260px;
  }
}

@media (min-width: 2560px) {
  :root {
    --sidebar-width: 280px;
  }
}

@media (min-width: 3840px) {
  :root {
    --sidebar-width: 320px;
  }
}

@media (max-width: 1024px) {
  .sidebar {
    width: 180px;
  }
}

@media (max-width: 768px) {
  .sidebar {
    width: 260px;
  }
}

@media (max-width: 480px) {
  .sidebar {
    width: 80vw;
  }
}
</style>
