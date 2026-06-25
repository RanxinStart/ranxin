<template>
  <AppLayout v-if="isLoggedIn">
    <template #content>
      <n-config-provider :theme="darkTheme" :theme-overrides="themeOverrides">
        <n-message-provider>
          <router-view v-slot="{ Component }">
            <transition name="page-fade" mode="out-in">
              <component :is="Component" />
            </transition>
          </router-view>
          <FunctionGenView />
        </n-message-provider>
      </n-config-provider>
    </template>
  </AppLayout>
  <router-view v-else />
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { NMessageProvider, NConfigProvider, darkTheme } from 'naive-ui'
import { FunctionGenView } from '@stardev/fn-component-gen'
import { isAuthenticated, removeToken } from '@/utils/auth'
import { authApi } from '@/api'
import AppLayout from '@/layout/AppLayout.vue'
import { themeOverrides } from '@/layout/theme'

const route = useRoute()
const isLoggedIn = ref(isAuthenticated())
let verificationInterval: number | null = null

watch(
  () => route.fullPath,
  () => {
    isLoggedIn.value = isAuthenticated()
  }
)

const verifyToken = async () => {
  if (!isAuthenticated()) {
    isLoggedIn.value = false
    return
  }

  try {
    await authApi.verifyToken()
  } catch {
    removeToken()
    isLoggedIn.value = false
  }
}

onMounted(() => {
  verifyToken()
  verificationInterval = window.setInterval(verifyToken, 300000)
})

onUnmounted(() => {
  if (verificationInterval) {
    clearInterval(verificationInterval)
  }
})
</script>
