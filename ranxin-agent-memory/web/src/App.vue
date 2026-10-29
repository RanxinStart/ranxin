<template>
  <AppLayout v-if="isLoggedIn">
    <template #content>
      <router-view v-slot="{ Component }">
        <transition name="page" mode="out-in">
          <component :is="Component" />
        </transition>
      </router-view>
      <FunctionGenView />
    </template>
  </AppLayout>

  <router-view v-else />
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FunctionGenView } from '@stardev/fn-component-gen'
import AppLayout from '@/layout/AppLayout.vue'
import { authApi } from '@/api'
import { isAuthenticated, removeToken } from '@/utils/auth'

const route = useRoute()
const isLoggedIn = ref(isAuthenticated())
let verificationTimer: number | null = null

watch(
  () => route.fullPath,
  () => {
    isLoggedIn.value = isAuthenticated()
  },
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
  verificationTimer = window.setInterval(verifyToken, 300000)
})

onUnmounted(() => {
  if (verificationTimer) {
    window.clearInterval(verificationTimer)
  }
})
</script>
