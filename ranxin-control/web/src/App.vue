<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'

const route = useRoute()
const isLoginPage = computed(() => route.path === '/login')
</script>

<template>
  <div class="min-h-screen bg-rx-bg text-rx-text font-sans">
    <template v-if="isLoginPage">
      <RouterView />
    </template>
    <template v-else>
      <AppHeader />
      <div class="flex pt-16">
        <AppSidebar />
        <main class="flex-1 p-6 overflow-auto">
          <RouterView />
        </main>
      </div>
    </template>
  </div>
</template>
