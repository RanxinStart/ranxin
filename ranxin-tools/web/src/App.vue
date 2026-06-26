<script setup lang="ts">
import { useDark } from '@vueuse/core'
import { FunctionGenView } from '@stardev/fn-component-gen'

useDark()
</script>

<template>
  <FunctionGenView />
  <router-view />
</template>
