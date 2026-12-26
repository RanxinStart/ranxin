<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import { toolsRegistry } from "@/registry/tools";

const props = defineProps<{
  id: string;
}>();

const tool = computed(() => toolsRegistry[props.id]);
const isFullscreen = computed(() => tool.value?.fullscreen === true);
const isWide = computed(() => tool.value?.wide === true);
const ToolComponent = computed(() => {
  if (!tool.value) return null;
  return defineAsyncComponent(tool.value.component);
});
</script>

<template>
  <div
    class="relative w-full"
    :class="
      isFullscreen
        ? 'h-full max-w-none'
        : isWide
          ? 'w-full max-w-none'
          : 'mx-auto mt-10 max-w-[1200px]'
    "
  >
    <div v-if="!tool" class="glass-card mt-16 w-full px-8 py-16 text-center">
      <h2 class="mb-4 font-serif text-2xl tracking-[0.06em] text-ink">似乎找不到你想要的工具呢…</h2>
      <p class="mb-8 text-sm text-ink-dim">工具可能已被移除或路径错误。</p>
      <router-link
        to="/"
        class="inline-block border border-gold/40 px-8 py-3 text-xs tracking-[0.2em] text-gold transition-colors hover:border-gold hover:bg-gold/10"
      >
        返回大厅
      </router-link>
    </div>

    <div v-else class="animate-slide-up w-full" :class="isFullscreen ? 'h-full' : ''">
      <div v-if="!isFullscreen" :class="isWide ? 'mb-2' : 'mb-8'">
        <div
          class="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
          :class="isWide ? 'mb-1.5' : 'mb-3'"
        >
          <div>
            <h2
              class="font-serif font-semibold tracking-[0.05em] text-ink"
              :class="isWide ? 'text-lg' : 'text-[26px]'"
            >
              {{ tool.name }}
            </h2>
            <p class="mt-1.5 text-xs tracking-[0.02em] text-ink-dim">{{ tool.description }}</p>
          </div>
          <div id="tool-header-actions" class="shrink-0" />
        </div>
        <div class="hairline" />
      </div>

      <div :class="isFullscreen ? 'h-full' : 'pb-4'">
        <Suspense>
          <template #default>
            <component :is="ToolComponent" />
          </template>
          <template #fallback>
            <div class="flex h-48 flex-col items-center justify-center">
              <div
                class="mb-3 h-7 w-7 animate-spin rounded-full border border-ink/15 border-t-gold"
              />
              <span class="text-[11px] tracking-[0.2em] text-ink-mute">加载中…</span>
            </div>
          </template>
        </Suspense>
      </div>
    </div>
  </div>
</template>
