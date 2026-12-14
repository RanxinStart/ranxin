<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import WorkspaceShell from "@/layouts/WorkspaceShell.vue";

const ready = ref(false);
void useRouter()
  .isReady()
  .then(() => {
    ready.value = true;
  });
</script>
<template
  ><WorkspaceShell v-if="ready" /></template
>
