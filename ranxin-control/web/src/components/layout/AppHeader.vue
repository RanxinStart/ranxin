<script setup lang="ts">
import { ChevronRight, Menu, Moon, Sun } from "lucide-vue-next";
import { computed } from "vue";
import { useRoute } from "vue-router";
import AppIconButton from "@/components/base/AppIconButton.vue";
import { useTheme } from "@/composables/useTheme";
import { pageFor } from "@/navigation";
import SiteNavigation from "./SiteNavigation.vue";

defineEmits<{ menu: [] }>();
const route = useRoute();
const page = computed(() => pageFor(route.path));
const { theme, toggleTheme } = useTheme();
</script>
<template>
  <header
    class="flex min-h-[72px] items-center justify-between gap-4 border-b border-rx-border bg-rx-panel px-[clamp(20px,3.5vw,56px)] py-3.5"
  >
    <div class="flex items-center gap-3 min-w-0">
      <AppIconButton label="打开导航菜单" class="lg:hidden" @click="$emit('menu')">
        <Menu :size="20" />
      </AppIconButton>
      <span class="text-rx-muted text-sm hidden sm:inline">{{ page.group }}</span>
      <ChevronRight :size="14" class="text-rx-muted hidden sm:block" />
      <span class="text-sm font-medium truncate">{{ page.title }}</span>
    </div>
    <div class="flex items-center gap-2 sm:gap-4">
      <SiteNavigation />
      <AppIconButton
        :label="theme === 'light' ? '切换深色主题' : '切换浅色主题'"
        @click="toggleTheme"
      >
        <Moon v-if="theme === 'light'" :size="18" /><Sun v-else :size="18" />
      </AppIconButton>
    </div>
  </header>
</template>
