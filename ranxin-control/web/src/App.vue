<script setup lang="ts">
import AppHeader from './components/AppHeader.vue'
import AppSidebar from './components/AppSidebar.vue'
</script>

<template>
  <div class="min-h-screen bg-rx-bg text-rx-text font-sans">
    <AppHeader />
    <div class="flex pt-16">
      <AppSidebar />
      <main class="flex-1 p-6 overflow-auto">
        <RouterView />
      </main>
    </div>
  </div>
</template>
