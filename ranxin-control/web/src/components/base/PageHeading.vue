<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { pageFor } from "@/navigation";

defineProps<{ title?: string }>();
const route = useRoute();
const page = computed(() => pageFor(route.path));
</script>
<template>
  <div class="page-heading">
    <p class="eyebrow">{{ page.group }}</p>
    <h2>{{ title || page.title }}</h2>
    <p class="page-description">{{ page.description }}</p>
  </div>
</template>
