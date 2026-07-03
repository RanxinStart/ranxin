<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'

const route = useRoute()
const isLoginPage = computed(() => route.path === '/login')
</script>

<template>
  <div class="min-h-screen bg-rx-bg text-rx-text font-sans antialiased">
    <template v-if="isLoginPage">
      <RouterView />
    </template>
    <template v-else>
      <div class="flex min-h-screen">
        <AppSidebar />
        <div class="flex-1 flex flex-col min-w-0">
          <AppHeader />
          <main class="flex-1 overflow-auto p-6 bg-rx-bg">
            <RouterView />
          </main>
        </div>
      </div>
    </template>
  </div>
</template>
