<script setup lang="ts">
import { SwitchRoot, SwitchThumb } from "reka-ui";

defineProps<{ label: string }>();
const model = defineModel<boolean>({ required: true });
</script>
<template>
  <SwitchRoot
    v-model="model"
    :aria-label="label"
    class="relative h-6 w-11 shrink-0 cursor-pointer rounded-full bg-paper-deep transition-colors data-[state=checked]:bg-accent"
  >
    <SwitchThumb
      class="block size-5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[22px]"
    />
  </SwitchRoot>
</template>
