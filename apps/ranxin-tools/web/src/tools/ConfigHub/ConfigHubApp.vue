<script setup lang="ts">
import { isAuthenticated } from "@/auth/useAuth";
import ConfigHubLogin from "./ConfigHubLogin.vue";
import ConfigHubWorkspace from "./ConfigHubWorkspace.vue";
</script>

<template>
  <div class="h-full w-full">
    <ConfigHubLogin v-if="!isAuthenticated" />
    <ConfigHubWorkspace v-else />
  </div>
</template>
