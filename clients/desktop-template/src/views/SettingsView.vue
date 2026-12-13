<script setup lang="ts">
import { useAppearance } from "@/composables/useAppearance";

const { preference } = useAppearance();
const choices = [
  { value: "auto", label: "跟随系统" },
  { value: "light", label: "浅色" },
  { value: "dark", label: "深色" },
] as const;
</script>
<template>
  <h1 class="text-3xl font-semibold">外观设置</h1>
  <fieldset class="mt-8">
    <legend class="text-sm text-muted">主题偏好保存在当前设备上</legend>
    <div class="mt-4 grid grid-cols-3 gap-4">
      <label
        v-for="choice in choices"
        :key="choice.value"
        class="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-panel p-5 has-checked:border-brand has-checked:bg-tint"
      >
        <input
          v-model="preference"
          type="radio"
          name="appearance"
          class="accent-brand"
          :value="choice.value"
        >
        {{ choice.label }}
      </label>
    </div>
  </fieldset>
</template>
