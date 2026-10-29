<template>
  <!-- 移动端遮罩 -->
  <Transition name="veil">
    <div v-if="mobileNavOpen" class="nav-veil" @click="closeNav" />
  </Transition>

  <aside class="rail" :class="{ 'is-open': mobileNavOpen }">
    <router-link to="/overview" class="rail__brand" @click="closeNav">
      <span class="rail__mark" aria-hidden="true" />
      <span class="rail__title">记忆宫殿</span>
      <span class="rail__sub">Memory Palace</span>
    </router-link>

    <nav class="rail__nav" aria-label="主导航">
      <span class="label-caps rail__label">目录</span>
      <router-link
        v-for="item in navigation"
        :key="item.path"
        :to="item.path"
        class="rail__item"
        :class="{ 'is-active': route.path === item.path }"
        @click="closeNav"
      >
        <RIcon :icon="item.icon" :size="15" class="rail__icon" />
        <span class="rail__text">{{ item.label }}</span>
        <span class="rail__en">{{ item.en }}</span>
      </router-link>
    </nav>

    <div class="rail__foot">
      <div class="rail__account">
        <span class="rail__avatar" aria-hidden="true">燃</span>
        <div class="rail__who">
          <span class="rail__name">管理员</span>
          <span class="rail__role">Administrator</span>
        </div>
      </div>
      <button type="button" class="rail__logout" @click="logout">
        <RIcon :icon="LogOutOutline" :size="13" />
        退出登录
      </button>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import RIcon from '@/components/RIcon.vue'
import { LogOutOutline } from '@vicons/ionicons5'
import { navigation, mobileNavOpen } from './navigation'
import { removeToken } from '@/utils/auth'

const route = useRoute()
const router = useRouter()

const closeNav = () => {
  mobileNavOpen.value = false
}

const logout = () => {
  removeToken()
  router.push('/login')
}
</script>

<style scoped>
.rail {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  width: var(--rail-w);
  background: var(--surface-rail);
  border-right: 1px solid var(--line-1);
  transition: transform var(--dur-2) var(--ease-out);
}

/* 顶部的暖光，让暗色侧栏不至于死板 */
.rail::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: 220px;
  background: radial-gradient(240px 160px at 24% 0%, rgba(var(--sakura-rgb) / 0.09), transparent 70%);
  pointer-events: none;
}

/* ── 品牌区 ── */
.rail__brand {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 30px 22px 22px;
  border-bottom: 1px solid var(--line-1);
  text-decoration: none;
}

.rail__mark {
  width: 22px;
  height: 1px;
  margin-bottom: 14px;
  background: linear-gradient(90deg, var(--gold), transparent);
}

.rail__title {
  font-family: var(--font-serif);
  font-size: 21px;
  font-weight: 600;
  letter-spacing: 0.1em;
  color: var(--fg-1);
}

.rail__sub {
  margin-top: 6px;
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: var(--fg-4);
}

/* ── 导航 ── */
.rail__nav {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 20px 12px;
  overflow-y: auto;
}

.rail__label {
  padding: 0 10px;
  margin-bottom: 10px;
  font-size: 9.5px;
  color: var(--fg-4);
}

.rail__item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: var(--r-sm);
  color: var(--fg-3);
  text-decoration: none;
  transition:
    color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out);
}

.rail__item::before {
  content: '';
  position: absolute;
  left: -12px;
  top: 50%;
  width: 2px;
  height: 0;
  transform: translateY(-50%);
  border-radius: var(--r-pill);
  background: var(--sakura);
  transition: height var(--dur-2) var(--ease-out);
}

.rail__item:hover {
  color: var(--fg-1);
  background: rgba(237, 234, 244, 0.035);
}

.rail__item.is-active {
  color: var(--sakura);
  background: linear-gradient(90deg, rgba(var(--sakura-rgb) / 0.1), rgba(var(--sakura-rgb) / 0.015));
}

.rail__item.is-active::before {
  height: 16px;
}

.rail__icon {
  flex-shrink: 0;
  opacity: 0.8;
}

.rail__item.is-active .rail__icon {
  opacity: 1;
}

.rail__text {
  flex: 1;
  font-size: 13px;
  letter-spacing: 0.02em;
}

.rail__en {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--fg-4);
  opacity: 0;
  transform: translateX(-3px);
  transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-out);
}

.rail__item:hover .rail__en,
.rail__item.is-active .rail__en {
  opacity: 0.85;
  transform: translateX(0);
}

/* ── 底部 ── */
.rail__foot {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px 18px 20px;
  border-top: 1px solid var(--line-1);
}

.rail__account {
  display: flex;
  align-items: center;
  gap: 10px;
}

.rail__avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: 1px solid var(--line-3);
  border-radius: 50%;
  font-family: var(--font-serif);
  font-size: 12px;
  color: var(--fg-2);
}

.rail__who {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.rail__name {
  font-size: 12px;
  color: var(--fg-2);
}

.rail__role {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--fg-4);
}

.rail__logout {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 30px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: transparent;
  color: var(--fg-3);
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
  transition:
    color var(--dur-2) var(--ease-out),
    border-color var(--dur-2) var(--ease-out),
    background-color var(--dur-2) var(--ease-out);
}

.rail__logout:hover {
  color: var(--sakura);
  border-color: rgba(var(--sakura-rgb) / 0.4);
  background: rgba(var(--sakura-rgb) / 0.06);
}

/* ── 移动端 ── */
.nav-veil {
  position: fixed;
  inset: 0;
  z-index: 55;
  background: rgba(4, 7, 14, 0.66);
  backdrop-filter: blur(3px);
}

.veil-enter-active,
.veil-leave-active {
  transition: opacity var(--dur-2) var(--ease-out);
}

.veil-enter-from,
.veil-leave-to {
  opacity: 0;
}

@media (max-width: 1023px) {
  .rail {
    width: 268px;
    transform: translateX(-100%);
    box-shadow: var(--shadow-3);
  }

  .rail.is-open {
    transform: translateX(0);
  }
}
</style>
