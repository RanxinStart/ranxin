<script setup lang="ts">
import { defineProps, computed, defineAsyncComponent } from 'vue'
import { toolsRegistry } from '@/registry/tools'

const props = defineProps<{
  id: string
}>()

const tool = computed(() => toolsRegistry[props.id])
const ToolComponent = computed(() => {
  if (!tool.value) return null
  return defineAsyncComponent(tool.value.component as any)
})
</script>

<template>
  <!-- 工具容器：对话框化外壳 -->
  <div class="moon-dialog min-h-[70vh] overflow-hidden animate-slide-up">
    <!-- 未找到工具：对话框空状态 -->
    <div
      v-if="!tool"
      class="flex flex-col items-center justify-center h-[50vh] text-center px-6"
    >
      <div class="text-6xl mb-4 text-gold opacity-50">◇</div>
      <h2 class="font-serif text-2xl font-bold text-moon mb-2 tracking-wide">未找到该工具</h2>
      <p class="font-sans text-moon-mute mb-6">可能已下线或 URL 有误</p>
      <router-link
        to="/"
        class="px-6 py-2.5 bg-gold text-ink-deep font-serif font-bold tracking-wider hover:shadow-gold-glow hover:bg-gold-bright transition-all"
      >
        ◇ 返回大厅
      </router-link>
    </div>

    <!-- 工具内容 -->
    <div v-else class="h-full">
      <!-- 工具头部：金线分隔 -->
      <div
        class="px-8 py-5"
        style="background: rgba(15, 20, 40, 0.5); border-bottom: 1px solid var(--color-border-gold);"
      >
        <h2 class="font-serif text-xl font-bold text-moon flex items-center gap-3 tracking-wide">
          <span class="text-gold">◇</span>
          {{ tool.name }}
        </h2>
        <p class="font-sans text-sm text-moon-dim mt-1.5">{{ tool.description }}</p>
      </div>

      <!-- 工具主体 -->
      <div class="p-8">
        <Suspense>
          <template #default>
            <component :is="ToolComponent" />
          </template>
          <template #fallback>
            <!-- 加载态：金箔 spinner -->
            <div class="flex items-center justify-center h-64 text-moon-mute">
              <div
                class="animate-spin rounded-full h-8 w-8 mr-3"
                style="border: 2px solid var(--color-border-gold); border-top-color: var(--color-gold);"
              />
              <span class="font-serif tracking-wide">加载中...</span>
            </div>
          </template>
        </Suspense>
      </div>
    </div>
  </div>
</template>
