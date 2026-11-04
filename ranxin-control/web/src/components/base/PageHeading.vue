<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { pageFor } from "@/navigation";

defineProps<{ title?: string }>();
const route = useRoute();
const page = computed(() => pageFor(route.path));
</script>
<template>
  <div class="mb-6">
    <p class="mb-3 text-[10px] font-semibold uppercase tracking-[2px] text-rx-primary">
      {{ page.group }}
    </p>
    <h2 class="m-0 text-[clamp(25px,2.6vw,34px)] font-semibold leading-[1.35] tracking-[-1px]">
      {{ title || page.title }}
    </h2>
    <p class="mt-2.5 max-w-[64ch] text-[13px] leading-[1.8] text-rx-muted">
      {{ page.description }}
    </p>
  </div>
</template>
