<script setup lang="ts">
import { ChevronRight, Menu, Moon, Sun } from "lucide-vue-next";
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useTheme } from "@/composables/useTheme";
import { pageFor } from "@/navigation";
import SiteNavigation from "./SiteNavigation.vue";

defineEmits<{ menu: [] }>();
const route = useRoute();
const page = computed(() => pageFor(route.path));
const { theme, toggleTheme } = useTheme();
</script>
<template>
  <header class="app-header">
    <div class="flex items-center gap-3 min-w-0">
      <button
        type="button"
        class="icon-button lg:hidden"
        aria-label="打开导航菜单"
        @click="$emit('menu')"
      >
        <Menu :size="20" />
      </button>
      <span class="text-rx-muted text-sm hidden sm:inline">{{ page.group }}</span>
      <ChevronRight :size="14" class="text-rx-muted hidden sm:block" />
      <span class="text-sm font-medium truncate">{{ page.title }}</span>
    </div>
    <div class="flex items-center gap-2 sm:gap-4">
      <SiteNavigation />
      <button
        type="button"
        class="icon-button"
        :aria-label="theme === 'light' ? '切换深色主题' : '切换浅色主题'"
        @click="toggleTheme"
      >
        <Moon v-if="theme === 'light'" :size="18" /><Sun v-else :size="18" />
      </button>
    </div>
  </header>
</template>
