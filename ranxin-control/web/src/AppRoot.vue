<script setup lang="ts">
import { FunctionGenView } from "@stardev/fn-component-gen";
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import AppHeader from "@/components/layout/AppHeader.vue";
import AppSidebar from "@/components/layout/AppSidebar.vue";

const route = useRoute();
const isLoginPage = computed(() => route.path === "/login" || route.path === "/oauth/approve");
const menuOpen = ref(false);
</script>

<template>
  <FunctionGenView />
  <div class="min-h-screen bg-rx-bg text-rx-text font-sans antialiased">
    <template v-if="isLoginPage">
      <RouterView />
    </template>
    <template v-else>
      <div class="flex min-h-screen">
        <AppSidebar v-model:open="menuOpen" />
        <div class="flex-1 flex flex-col min-w-0">
          <AppHeader @menu="menuOpen = !menuOpen" />
          <main
            id="main-content"
            class="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 pt-[26px] pb-10 sm:px-[clamp(20px,3.5vw,56px)] sm:pt-10 sm:pb-16"
          >
            <RouterView />
          </main>
        </div>
      </div>
    </template>
  </div>
</template>
