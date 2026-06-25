<script setup lang="ts">
import { defineProps } from 'vue'
import { toolsRegistry } from '@/registry/tools'

const props = defineProps<{
  id: string
}>()

const tool = toolsRegistry[props.id]
</script>

<template>
  <div class="w-full min-h-screen bg-transparent">
    <component v-if="tool" :is="tool.component" :isEmbed="true" />
    <div v-else class="flex h-full items-center justify-center text-gray-500">
      Tool not found
    </div>
  </div>
</template>
